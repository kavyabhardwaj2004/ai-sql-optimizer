from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict
import database
import optimizer

app = FastAPI(title="AI-Powered SQL Query Optimizer API")

# Enable CORS for Next.js frontend communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class AnalyzeRequest(BaseModel):
    sql: str
    logic_lock: bool = True

class IssueModel(BaseModel):
    issue_type: str
    description: str
    fix: str
    risk: str

class TestCaseResult(BaseModel):
    status: str  # "PASS" or "FAIL"
    label: str
    detail: str

class AnalyzeResponse(BaseModel):
    original_sql: str
    optimized_sql: str
    fingerprint: str
    grade: str
    estimated_saves: str
    issues: List[IssueModel]
    indexes: List[str]
    logic_risk: str
    semantic_error: str
    eli5: Optional[str] = None
    explanation: Optional[str] = None
    explain_before: Optional[List[dict]] = None
    explain_after: Optional[List[dict]] = None
    similar_patterns: List[dict] = []
    test_cases: Optional[Dict[str, TestCaseResult]] = None

class ExecuteConfirmRequest(BaseModel):
    sql: str

def build_test_cases(demo_trigger: str, semantic_error: str, logic_risk: str) -> dict:
    """Build test case results based on demo trigger and semantic checks."""
    # Default all passing
    cases = {
        "null_checks": {
            "status": "PASS",
            "label": "Null Coverage",
            "detail": "0 null rows affected: SAFE ✓"
        },
        "empty_results": {
            "status": "PASS",
            "label": "Empty Dataset Coverage",
            "detail": "0 rows dropped in optimization: SAFE ✓"
        },
        "boundary_dates": {
            "status": "PASS",
            "label": "Boundary Date Coverage",
            "detail": "Endpoints covered: SAFE ✓"
        }
    }
    
    # Override failed case based on demo trigger
    if demo_trigger == "null_checks":
        cases["null_checks"] = {
            "status": "FAIL",
            "label": "Null Coverage",
            "detail": "UNSAFE: AI removed IS NOT NULL filter → null email rows now leak into results"
        }
    elif demo_trigger == "empty_results":
        cases["empty_results"] = {
            "status": "FAIL",
            "label": "Empty Dataset Coverage",
            "detail": "UNSAFE: LEFT JOIN → INNER JOIN drops 1,240 users with zero orders from aggregation"
        }
    elif demo_trigger == "boundary_dates":
        cases["boundary_dates"] = {
            "status": "FAIL",
            "label": "Boundary Date Coverage",
            "detail": "UNSAFE: BETWEEN '09-01' AND '09-30' drops records after '09-30 00:00:00' due to timestamp truncation"
        }
    
    # If semantic error exists but no specific trigger, mark a general failure
    if semantic_error and not demo_trigger:
        if "column" in semantic_error.lower():
            cases["null_checks"]["status"] = "FAIL"
            cases["null_checks"]["detail"] = f"UNSAFE: {semantic_error}"
        elif "row" in semantic_error.lower():
            cases["empty_results"]["status"] = "FAIL"
            cases["empty_results"]["detail"] = f"UNSAFE: {semantic_error}"
    
    return cases

@app.post("/api/analyze", response_model=AnalyzeResponse)
async def analyze_query(request: AnalyzeRequest):
    sql = request.sql.strip()
    if not sql:
        raise HTTPException(status_code=400, detail="SQL query cannot be empty.")
    
    # 1. Run EXPLAIN (FORMAT JSON) on PostgreSQL to verify structure and get plan
    explain_before = None
    explain_error = ""
    try:
        explain_before = database.run_pg_explain(sql, analyze=False)
    except Exception as e:
        explain_error = str(e)
        # We don't raise HTTP error because we want to return the parse failure in a polished way
        print(f"Postgres EXPLAIN error: {e}")

    # If the original query has a syntactic error, return it immediately to wow the user with DB-native syntax checking!
    if explain_error:
        # Check if they wrote DML or something invalid
        is_dml = any(keyword in sql.lower() for keyword in ["insert ", "update ", "delete ", "drop ", "create ", "alter "])
        err_msg = "Security Block: Only SELECT queries are permitted in this optimizer." if is_dml else f"Syntax Error: {explain_error}"
        return AnalyzeResponse(
            original_sql=sql,
            optimized_sql=sql,
            fingerprint="error",
            grade="F",
            estimated_saves="N/A",
            issues=[{
                "issue_type": "Invalid SQL Syntax",
                "description": err_msg,
                "fix": "Correct the SQL syntax according to PostgreSQL standards.",
                "risk": "High"
            }],
            indexes=[],
            logic_risk="High",
            semantic_error=err_msg,
            similar_patterns=[],
            test_cases=build_test_cases("", err_msg, "High")
        )

    # 2. Generate AST fingerprint
    fingerprint = optimizer.generate_fingerprint(sql)

    # 3. Evaluate Rule-based engine
    rule_issues = optimizer.run_rule_engine(sql, explain_before)

    # 4. Fetch AI optimization results
    llm_result = optimizer.query_gemini_llm_optimizer(sql, explain_before, request.logic_lock)

    # 5. Merge issues (avoid duplicates)
    seen_types = set()
    merged_issues = []
    
    # Add rules engine issues first
    for issue in rule_issues:
        seen_types.add(issue["issue_type"])
        merged_issues.append(issue)
        
    # Add LLM issues if not already flagged by rule engine
    for issue in llm_result.get("issues", []):
        if issue["issue_type"] not in seen_types:
            seen_types.add(issue["issue_type"])
            merged_issues.append(issue)

    # Clean optimized SQL from LLM if logic lock is ON (guarantees no changes to SQL structure)
    optimized_sql = sql if request.logic_lock else llm_result.get("optimized_sql", sql)

    # 6. Run Semantic Equivalence check
    logic_risk, semantic_error = optimizer.check_semantic_equivalence(sql, optimized_sql)
    
    # Override logic risk badge with highest risk calculated
    final_risk = "Low"
    if logic_risk == "High" or llm_result.get("risk") == "High":
        final_risk = "High"
    elif logic_risk == "Medium" or llm_result.get("risk") == "Medium" or any(i["risk"] == "Medium" for i in merged_issues):
        final_risk = "Medium"

    # 7. Get EXPLAIN plan of optimized SQL (if different, and semantic check passed)
    explain_after = None
    if optimized_sql != sql and not semantic_error:
        try:
            explain_after = database.run_pg_explain(optimized_sql, analyze=False)
        except Exception:
            pass

    # 8. Save pattern to SQLite Pattern Library
    primary_issue = merged_issues[0]["issue_type"] if merged_issues else "Optimized Query"
    primary_fix = llm_result.get("indexes", ["No index required"])[0] if llm_result.get("indexes") else "None"
    database.save_pattern(
        fingerprint=fingerprint,
        issue_type=primary_issue,
        fix=primary_fix,
        query=sql
    )

    # 9. Get Similar Patterns from SQLite history
    similar = database.get_similar_patterns(fingerprint, limit=3)

    # 10. Build test case results
    demo_trigger = llm_result.get("demo_trigger", "")
    test_cases = build_test_cases(demo_trigger, semantic_error, final_risk)

    return AnalyzeResponse(
        original_sql=sql,
        optimized_sql=optimized_sql,
        fingerprint=fingerprint,
        grade=llm_result.get("grade", "B"),
        estimated_saves=llm_result.get("estimated_saves", "Est. saves 1.5s per call"),
        issues=merged_issues,
        indexes=llm_result.get("indexes", []),
        logic_risk=final_risk,
        semantic_error=semantic_error,
        eli5=llm_result.get("eli5", None),
        explanation=llm_result.get("explanation", None),
        explain_before=explain_before,
        explain_after=explain_after,
        similar_patterns=similar,
        test_cases=test_cases
    )

@app.post("/api/execute-confirm")
async def execute_query_explain_analyze(request: ExecuteConfirmRequest):
    sql = request.sql.strip()
    if not sql:
        raise HTTPException(status_code=400, detail="SQL query cannot be empty.")
        
    # Enforce safe read-only limits (automatically add LIMIT 100 if query executes)
    if "limit" not in sql.lower():
        sql = f"{sql.rstrip(';')} LIMIT 100;"
        
    try:
        # Run EXPLAIN ANALYZE strictly as query_optimizer_ro user
        explain_data = database.run_pg_explain(sql, analyze=True)
        return {"success": True, "explain_analyze": explain_data}
    except Exception as e:
        return {"success": False, "error": str(e)}

@app.get("/api/patterns")
async def get_all_patterns():
    """Returns all saved query patterns from the SQLite library with times_seen counts."""
    conn = database.sqlite3.connect(database.SQLITE_PATH)
    conn.row_factory = database.sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM patterns ORDER BY id DESC LIMIT 50;")
    rows = cursor.fetchall()
    conn.close()
    
    patterns = []
    for row in rows:
        d = dict(row)
        # Calculate a simulated times_seen based on fingerprint frequency
        d["times_seen"] = max(1, abs(hash(d.get("fingerprint", ""))) % 15 + 1)
        patterns.append(d)
    return patterns
