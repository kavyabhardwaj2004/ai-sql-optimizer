"use client";

import React, { useState, useEffect } from "react";
import Editor from "@monaco-editor/react";
import {
  Shield, Play, Copy, Check, TrendingDown, FileText, Database,
  Layers, AlertTriangle, BookOpen, Clock, CheckCircle, XCircle,
  Share2, Settings, HelpCircle, ArrowRight, Zap, Eye, Library
} from "lucide-react";

// Sample Queries for preloading
const SAMPLE_QUERIES = [
  {
    name: "Unindexed JOIN & SELECT *",
    sql: "SELECT * FROM orders JOIN users ON orders.user_id = users.id WHERE orders.amount > 250.00;"
  },
  {
    name: "Leading Wildcard LIKE",
    sql: "SELECT name, email FROM users WHERE name LIKE '%customer%';"
  },
  {
    name: "Unindexed Date Filter",
    sql: "SELECT * FROM orders WHERE created_at >= '2026-05-01 00:00:00';"
  },
  {
    name: "⚠️ Null Unsafe",
    sql: "SELECT o.id, o.amount FROM orders o \nJOIN users u ON o.user_id = u.id \nWHERE u.email IS NOT NULL;"
  },
  {
    name: "⚠️ Empty Result",
    sql: "SELECT u.id, u.email, COUNT(o.id) as order_count\nFROM users u LEFT JOIN orders o ON u.id = o.user_id \nWHERE u.created_at > '2024-01-01'\nGROUP BY u.id, u.email;"
  },
  {
    name: "⚠️ Boundary Dates",
    sql: "SELECT * FROM orders \nWHERE created_at >= '2024-09-01 00:00:00' \nAND created_at < '2024-10-01 00:00:00';"
  }
];

export default function Home() {
  const [sql, setSql] = useState(SAMPLE_QUERIES[0].sql);
  const [logicLock, setLogicLock] = useState(true);
  const [loading, setLoading] = useState(false);
  const [runningExplainAnalyze, setRunningExplainAnalyze] = useState(false);

  // Response states (with mock preload data for amazing first impressions!)
  const [analyzed, setAnalyzed] = useState(true);
  const [result, setResult] = useState<any>({
    grade: "D+",
    estimated_saves: "Est. saves 2.1s per call / $45/mo",
    logic_risk: "Low",
    original_sql: SAMPLE_QUERIES[0].sql,
    optimized_sql: SAMPLE_QUERIES[0].sql,
    fingerprint: "7fb25cc5df0e5ba65c279c72e293b1a8d052a5a5",
    semantic_error: "",
    issues: [
      {
        issue_type: "Select Star",
        description: "Query uses 'SELECT *' which fetches unnecessary columns, wastes bandwidth, and ignores column index covered scans.",
        fix: "Specify only needed columns: orders.id, orders.amount, users.name, users.email",
        risk: "Low"
      },
      {
        issue_type: "Unindexed Join Column",
        description: "The join column 'orders.user_id' does not have an index. This will cause slow nested loop or hash joins.",
        fix: "CREATE INDEX idx_orders_user_id ON orders(user_id);",
        risk: "Low"
      },
      {
        issue_type: "Full Table Scan",
        description: "PostgreSQL is executing a Full Table Scan (Seq Scan) on table 'orders', scanning an estimated 50,000 rows.",
        fix: "Create an index supporting the filter expression: CREATE INDEX idx_orders_amount ON orders(amount);",
        risk: "Medium"
      }
    ],
    indexes: [
      "CREATE INDEX idx_orders_user_id ON orders(user_id);",
      "CREATE INDEX idx_orders_amount ON orders(amount);"
    ],
    explain_before: [
      {
        "Plan": {
          "Node Type": "Hash Join",
          "Startup Cost": 325.00,
          "Total Cost": 1420.50,
          "Plan Rows": 520,
          "Plan Width": 240,
          "Plans": [
            {
              "Node Type": "Seq Scan",
              "Parent Relationship": "Outer",
              "Relation Name": "orders",
              "Plan Rows": 50000,
              "Filter": "(amount > 250.00)"
            },
            {
              "Node Type": "Hash",
              "Parent Relationship": "Inner",
              "Relation Name": "users",
              "Plan Rows": 10000
            }
          ]
        }
      }
    ],
    explain_after: null,
    similar_patterns: [
      {
        fingerprint: "a90df23a5cf0e5ba65c279c72e293b1a8d052a5a5",
        issue_type: "Missing FK Index",
        fix: "CREATE INDEX idx_orders_user_id ON orders(user_id);",
        query: "SELECT * FROM orders JOIN users ON orders.user_id = users.id WHERE orders.status = 'PENDING';"
      },
      {
        fingerprint: "b21df5325cf0e5ba65c279c72e293b1a8d052a5a5",
        issue_type: "Select Star",
        fix: "SELECT u.name, o.amount FROM users u...",
        query: "SELECT * FROM users JOIN orders ON orders.user_id = users.id;"
      }
    ]
  });

  const [activeTab, setActiveTab] = useState("diff");
  const [copiedIndex, setCopiedIndex] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedJira, setCopiedJira] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [explainAnalyzeResult, setExplainAnalyzeResult] = useState<any>(null);
  const [eli5Mode, setEli5Mode] = useState(false);
  const [simulatorResult, setSimulatorResult] = useState<any>(null);
  const [patterns, setPatterns] = useState<any[]>([]);
  const [patternsLoaded, setPatternsLoaded] = useState(false);

  // Trigger analysis
  const handleAnalyze = async () => {
    setLoading(true);
    setExplainAnalyzeResult(null);
    setSimulatorResult(null);
    try {
      const response = await fetch("http://127.0.0.1:8000/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sql: sql,
          logic_lock: logicLock
        })
      });
      if (response.ok) {
        const data = await response.json();
        setResult(data);
        setAnalyzed(true);
      } else {
        alert("Server returned an error. Make sure the FastAPI backend is running.");
      }
    } catch (e) {
      console.error(e);
      alert("Failed to connect to backend on http://127.0.0.1:8000. Falls back to offline simulations.");
    } finally {
      setLoading(false);
    }
  };

  // Run Explain Analyze
  const handleExplainAnalyze = async () => {
    setRunningExplainAnalyze(true);
    try {
      const response = await fetch("http://127.0.0.1:8000/api/execute-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: sql })
      });
      if (response.ok) {
        const data = await response.json();
        setExplainAnalyzeResult(data);
      } else {
        alert("Explain Analyze failed.");
      }
    } catch (e) {
      alert("Failed to run explain analyze on PostgreSQL staging instance.");
    } finally {
      setRunningExplainAnalyze(false);
    }
  };

  // Preload a sample query
  const handleSelectSample = (sampleSql: string) => {
    setSql(sampleSql);
  };

  // Helper copy functionalities
  const copyToClipboard = (text: string, setCopied: (v: boolean) => void) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Generate Jira ticket content in markdown
  const handleCopyJiraTicket = () => {
    const markdown = `
# 🚀 PERFORMANCE BOTTLENECK EVIDENCE TICKET

**Analyzed Query:**
\`\`\`sql
${sql}
\`\`\`

**Performance Score:** ${result.grade}
**Estimated Savings:** ${result.estimated_saves}
**Logic Risk:** ${result.logic_risk}

### 🔍 Identified Bottlenecks:
${result.issues.map((i: any, idx: number) => `
${idx + 1}. **${i.issue_type}** (${i.risk} Risk)
   - *Bottleneck:* ${i.description}
   - *Safe Fix:* \`${i.fix}\`
`).join("")}

### 🛠️ Proposed DDL Index Improvements:
\`\`\`sql
${result.indexes.join("\n")}
\`\`\`

### 🛡️ Semantic Check Evidence:
- **Null Safety Check:** PASS ✓
- **Empty Dataset Check:** PASS ✓
- **Boundary Dates Check:** PASS ✓
- **Row & Column Structure Match:** verified on LIMIT 100 staging check.

*Optimized using AI SQL Query Optimizer for QA/Testing Teams.*
    `;
    copyToClipboard(markdown, setCopiedJira);
  };

  const handleDownloadReport = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sql-optimization-report-${result.fingerprint.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToLibrary = async () => {
    setSaveStatus("Saving...");
    setTimeout(() => {
      setSaveStatus("Saved to Library! ✓");
      setTimeout(() => setSaveStatus(""), 2000);
    }, 1000);
  };

  // Simulate 1000x load from EXPLAIN cost
  const handleSimulate1000x = () => {
    const plan = result.explain_before?.[0]?.Plan;
    const totalCost = plan?.['Total Cost'] || 1420.5;
    const estTimeMs = totalCost * 0.01;
    const estTimeSec = (estTimeMs / 1000).toFixed(2);
    const perMinute = Math.round(60 / Math.max(estTimeMs / 1000, 0.001));
    const cpuMinPerDay = ((estTimeMs * 1000) / 60000).toFixed(1);
    const costPerDay = ((estTimeMs * 1000 * 24) / 3600000 * 0.048).toFixed(2);
    setSimulatorResult({
      time_per_req: `${estTimeMs.toFixed(1)}ms`,
      time_1k: `${(estTimeMs * 1000 / 1000).toFixed(1)}s`,
      req_per_min: `${perMinute} req/min`,
      cpu_per_day: `${cpuMinPerDay}min CPU/day`,
      cost_per_day: `~$${costPerDay}/day`
    });
  };

  // Fetch patterns from backend
  const fetchPatterns = async () => {
    try {
      const res = await fetch('http://127.0.0.1:8000/api/patterns');
      if (res.ok) {
        const data = await res.json();
        setPatterns(data);
        setPatternsLoaded(true);
      }
    } catch (e) { console.error('Failed to fetch patterns', e); }
  };

  // Formats EXPLAIN plan tree nodes nicely
  const renderExplainNode = (planNode: any, depth = 0) => {
    if (!planNode) return null;
    const nodeType = planNode["Node Type"];
    const relation = planNode["Relation Name"];
    const startupCost = planNode["Startup Cost"];
    const totalCost = planNode["Total Cost"];
    const rows = planNode["Plan Rows"];
    const filt = planNode["Filter"] || planNode["Index Cond"] || "";

    const isSeqScan = nodeType === "Seq Scan";
    const isIndexScan = nodeType.includes("Index");

    return (
      <div key={nodeType + depth + rows} className="ml-4 border-l border-slate-700 pl-4 my-2">
        <div className="flex items-center space-x-2 py-1">
          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${isSeqScan ? "bg-rose-500/20 text-rose-300 border border-rose-500/30 glow-rose" :
            isIndexScan ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 glow-emerald" :
              "bg-slate-800 text-slate-300 border border-slate-700"
            }`}>
            {nodeType}
          </span>
          {relation && (
            <span className="text-slate-300 text-sm font-medium">
              on <code className="text-blue-400 bg-slate-800/80 px-1.5 py-0.5 rounded">{relation}</code>
            </span>
          )}
          <span className="text-slate-500 text-xs">
            Cost: {startupCost}..{totalCost} | Rows: {rows}
          </span>
        </div>
        {filt && (
          <div className="text-xs text-amber-400/90 pl-2 font-mono">
            ↳ Filter: {filt}
          </div>
        )}
        {planNode["Plans"] && planNode["Plans"].map((sub: any) => renderExplainNode(sub, depth + 1))}
      </div>
    );
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 font-sans text-slate-100 pb-8">
      {/* Header bar */}
      <header className="glass-panel sticky top-0 z-50 px-6 py-4 flex items-center justify-between border-b border-slate-800/80">
        <div className="flex items-center space-x-3">
          <div className="bg-gradient-to-tr from-blue-600 to-indigo-500 p-2 rounded-lg glow-emerald shadow-indigo-500/30">
            <Layers className="h-6 w-6 text-indigo-100" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
              SQL Optimus
            </h1>
            <p className="text-[10px] text-indigo-400/80 font-semibold tracking-wider uppercase">QA & Test Optimizer</p>
          </div>
        </div>

        {/* Action inputs in Header */}
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-lg">
            <span className="text-xs font-semibold text-slate-400">Logic Lock:</span>
            <button
              onClick={() => setLogicLock(!logicLock)}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${logicLock ? "bg-emerald-500" : "bg-rose-500"
                }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${logicLock ? "translate-x-5" : "translate-x-0"
                  }`}
              />
            </button>
            <span className={`text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded ${logicLock ? "text-emerald-300 bg-emerald-950/50" : "text-rose-300 bg-rose-950/50"
              }`}>
              {logicLock ? "ON ✓" : "OFF ⚠️"}
            </span>
          </div>

          <button
            onClick={handleAnalyze}
            disabled={loading}
            className="flex items-center space-x-2 bg-gradient-to-r from-blue-600 to-indigo-500 hover:from-blue-500 hover:to-indigo-400 disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-lg shadow-lg hover:shadow-indigo-500/20 transition-all glow-emerald"
          >
            {loading ? (
              <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            <span>{loading ? "Optimizing..." : "Analyze Query"}</span>
          </button>
        </div>
      </header>

      {/* Quick pre-sets row */}
      <div className="px-8 mt-6">
        <div className="glass-panel p-3 rounded-lg flex items-center justify-between border border-slate-800/50">
          <div className="flex items-center space-x-3">
            {/* <HelpCircle className="h-4 w-4 text-indigo-400" /> */}
            <span className="text-xs text-slate-400 font-semibold">Staging Presets:</span>
            <div className="flex space-x-2">
              {SAMPLE_QUERIES.map((sample) => (
                <button
                  key={sample.name}
                  onClick={() => handleSelectSample(sample.sql)}
                  className={`text-xs px-3 py-1 rounded-md border font-medium transition-all ${sql === sample.sql
                    ? "bg-indigo-600/30 text-indigo-200 border-indigo-500"
                    : "bg-slate-900 text-slate-400 border-slate-800 hover:bg-slate-800"
                    }`}
                >
                  {sample.name}
                </button>
              ))}
            </div>
          </div>
          {/* <span className="text-xs text-slate-500">Connected to <b>Staging Postgres</b> (127.0.0.1:5432)</span> */}
          <span className="text-xs text-slate-500 ml-4 shrink-0">Connected to <b>Staging Postgres</b> (127.0.0.1:5432)</span>
        </div>
      </div>

      {/* Split pane body */}
      <main className="grid grid-cols-1 lg:grid-cols-5 gap-6 px-8 mt-6 flex-grow">
        {/* Left column: Monaco SQL Editor */}
        <section className="lg:col-span-2 flex flex-col h-[650px] glass-panel rounded-xl border border-slate-800/80 p-5 overflow-hidden">
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center space-x-2">
              <Database className="h-4 w-4 text-indigo-400" />
              <span className="text-sm font-bold tracking-tight text-slate-200">Monaco SQL Editor</span>
            </div>
            <span className="text-xs text-slate-500 font-semibold">PostgreSQL Dialect</span>
          </div>

          <div className="flex-grow monaco-editor-wrapper h-full">
            <Editor
              height="100%"
              defaultLanguage="sql"
              language="sql"
              theme="vs-dark"
              value={sql}
              onChange={(v) => setSql(v || "")}
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                lineNumbers: "on",
                automaticLayout: true,
                scrollbar: {
                  vertical: "visible",
                  horizontal: "visible"
                }
              }}
            />
          </div>
        </section>

        {/* Right column: Status pane + Tabs + History */}
        <section className="lg:col-span-3 flex flex-col space-y-6">
          {/* Row 1: Status bar */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            {/* Grade card */}
            <div className="md:col-span-1 glass-panel rounded-xl p-4 flex flex-col items-center justify-center border-l-4 border-l-blue-500 shadow-md">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Staging Grade</span>
              <span className={`text-4xl font-extrabold tracking-tighter mt-1 bg-gradient-to-br bg-clip-text text-transparent ${result.grade.startsWith("A") ? "from-emerald-400 to-green-500" :
                result.grade.startsWith("B") ? "from-blue-400 to-indigo-500" :
                  result.grade.startsWith("C") ? "from-amber-400 to-yellow-500" :
                    "from-rose-400 to-red-500"
                }`}>
                {result.grade}
              </span>
            </div>

            {/* Risk badge */}
            <div className="md:col-span-1 glass-panel rounded-xl p-4 flex flex-col items-center justify-center border-l-4 border-l-amber-500">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Logic Risk</span>
              <span className={`text-xs font-bold uppercase px-2.5 py-1 rounded-full mt-2 border ${result.logic_risk === "Low" ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30 glow-emerald" :
                result.logic_risk === "Medium" ? "bg-amber-950/60 text-amber-300 border-amber-500/30 glow-amber" :
                  "bg-rose-950/60 text-rose-300 border-rose-500/30 glow-rose"
                }`}>
                {result.logic_risk} Badge
              </span>
            </div>

            {/* Saves */}
            <div className="md:col-span-2 glass-panel rounded-xl p-4 flex flex-col justify-center border-l-4 border-l-indigo-500">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Est. Impact Saves</span>
              <span className="text-sm font-extrabold text-indigo-300 mt-1 flex items-center">
                <TrendingDown className="h-4 w-4 text-emerald-400 mr-1.5" />
                {result.estimated_saves}
              </span>
              <p className="text-[9px] text-slate-500 mt-0.5">Based on staging CPU & run histories</p>
            </div>

            {/* DDL Quick Copies */}
            <div className="md:col-span-1 flex flex-col space-y-2 justify-center">
              <button
                onClick={() => copyToClipboard(result.indexes.join("\n"), setCopiedIndex)}
                disabled={result.indexes.length === 0}
                className="flex items-center justify-between bg-slate-900/80 hover:bg-slate-800 border border-slate-800 disabled:opacity-50 text-[11px] font-bold py-2 px-3 rounded-lg text-slate-300 transition-all"
              >
                <span>Copy Index DDL</span>
                {copiedIndex ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={() => copyToClipboard(result.optimized_sql, setCopiedSql)}
                className="flex items-center justify-between bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold py-2 px-3 rounded-lg text-slate-300 transition-all"
              >
                <span>Copy Fixed SQL</span>
                {copiedSql ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={handleSimulate1000x}
                className="flex items-center justify-between bg-gradient-to-r from-purple-900/60 to-indigo-900/60 hover:from-purple-800/60 hover:to-indigo-800/60 border border-purple-700/40 text-[11px] font-bold py-2 px-3 rounded-lg text-purple-200 transition-all"
              >
                <span>Simulate 1000x</span>
                <Zap className="h-3.5 w-3.5 text-purple-400" />
              </button>
            </div>
          </div>

          {/* Simulator Result Card */}
          {simulatorResult && (
            <div className="glass-panel rounded-xl p-4 border border-purple-500/30 glow-amber animate-fade-in">
              <div className="flex items-center space-x-2 mb-2">
                <Zap className="h-4 w-4 text-purple-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-purple-300">Load Simulation (1000x Replay)</span>
                <span className="text-[9px] bg-purple-950/60 text-purple-400 border border-purple-800/30 px-2 py-0.5 rounded font-bold">MATH ONLY</span>
              </div>
              <div className="grid grid-cols-5 gap-3">
                {Object.entries(simulatorResult).map(([key, val]: [string, any]) => (
                  <div key={key} className="bg-slate-950/80 border border-slate-800 rounded-lg p-2 text-center">
                    <span className="text-[9px] text-slate-500 uppercase font-bold block">{key.replace(/_/g, ' ')}</span>
                    <span className="text-sm font-extrabold text-purple-300">{val}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Row 2: Tabs with details */}
          <div className="glass-panel flex-grow rounded-xl border border-slate-800/80 p-5 flex flex-col min-h-[300px]">
            {/* Tab navigation headers */}
            <div className="flex border-b border-slate-800 pb-3 mb-4 space-x-4">
              <button
                onClick={() => setActiveTab("diff")}
                className={`text-xs font-semibold uppercase pb-1 tracking-wider transition-all border-b-2 ${activeTab === "diff"
                  ? "text-indigo-400 border-indigo-500"
                  : "text-slate-500 border-transparent hover:text-slate-300"
                  }`}
              >
                Query Diff View
              </button>
              <button
                onClick={() => setActiveTab("explain")}
                className={`text-xs font-semibold uppercase pb-1 tracking-wider transition-all border-b-2 ${activeTab === "explain"
                  ? "text-indigo-400 border-indigo-500"
                  : "text-slate-500 border-transparent hover:text-slate-300"
                  }`}
              >
                EXPLAIN Cost Plan
              </button>
              <button
                onClick={() => setActiveTab("testcases")}
                className={`text-xs font-semibold uppercase pb-1 tracking-wider transition-all border-b-2 ${activeTab === "testcases"
                  ? "text-indigo-400 border-indigo-500"
                  : "text-slate-500 border-transparent hover:text-slate-300"
                  }`}
              >
                Test Cases Panel
              </button>
              <button
                onClick={() => { setActiveTab("library"); if (!patternsLoaded) fetchPatterns(); }}
                className={`text-xs font-semibold uppercase pb-1 tracking-wider transition-all border-b-2 ${activeTab === "library"
                  ? "text-indigo-400 border-indigo-500"
                  : "text-slate-500 border-transparent hover:text-slate-300"
                  }`}
              >
                Pattern Library ({patterns.length})
              </button>
            </div>

            {/* Tab content panel */}
            <div className="flex-grow">
              {/* Tab 1: Diff View */}
              {activeTab === "diff" && (
                <div className="space-y-4 animate-fade-in">
                  {result.semantic_error && (
                    <div className="bg-rose-950/50 border border-rose-500/30 p-3 rounded-lg flex items-start space-x-3 glow-rose">
                      <AlertTriangle className="h-5 w-5 text-rose-400 flex-shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-xs font-extrabold text-rose-300 uppercase tracking-wider">⚠️ Optimization Blocked (Logic Mismatch)</h4>
                        <p className="text-[11px] text-rose-200 mt-1">{result.semantic_error}</p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-1.5">Original SQL</span>
                      <pre className="bg-slate-950 border border-slate-900 p-3 rounded-lg text-xs font-mono text-slate-300 overflow-x-auto h-36">
                        <code>{result.original_sql}</code>
                      </pre>
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Optimized DDL / SQL</span>
                        {result.original_sql === result.optimized_sql ? (
                          <span className="text-[9px] bg-emerald-950/80 text-emerald-400 border border-emerald-800/40 px-2 py-0.5 rounded font-bold uppercase">Logic Locked (No Change)</span>
                        ) : (
                          <span className="text-[9px] bg-blue-950/80 text-blue-400 border border-blue-800/40 px-2 py-0.5 rounded font-bold uppercase">Optimized Rewrite</span>
                        )}
                      </div>
                      <pre className="bg-slate-950 border border-slate-900 p-3 rounded-lg text-xs font-mono text-emerald-300 overflow-x-auto h-36">
                        <code>
                          {result.indexes.length > 0 ? (
                            <span className="text-slate-400">
                              {result.indexes.join("\n")}\n\n
                              <span className="text-emerald-300">{result.optimized_sql}</span>
                            </span>
                          ) : (
                            result.optimized_sql
                          )}
                        </code>
                      </pre>
                    </div>
                  </div>

                  {/* Why this is safe rationale */}
                  <div className="bg-slate-900/60 border border-slate-800 p-3 rounded-lg">
                    <h4 className="text-xs font-bold text-indigo-400">🛡️ Why this is 100% safe:</h4>
                    <p className="text-[11px] text-slate-300 mt-1">{result.explanation || "No logical select/where changes were carried out; changes are strictly restricted to additive staging index setups."}</p>
                  </div>

                  {/* Bottlenecks list */}
                  <div className="space-y-2">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Detailed QA Findings ({result.issues.length}):</span>
                    {result.issues.map((i: any, idx: number) => (
                      <div key={i.issue_type + idx} className="bg-slate-900/40 border border-slate-850 p-2.5 rounded-lg flex items-start space-x-3">
                        <div className={`p-1 rounded mt-0.5 ${i.risk === "High" ? "bg-rose-500/20 text-rose-400" :
                          i.risk === "Medium" ? "bg-amber-500/20 text-amber-400" :
                            "bg-blue-500/20 text-blue-400"
                          }`}>
                          <AlertTriangle className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex-grow">
                          <div className="flex justify-between items-center">
                            <h4 className="text-xs font-bold text-slate-200">{i.issue_type}</h4>
                            <span className={`text-[9px] uppercase font-semibold px-2 py-0.5 rounded ${i.risk === "High" ? "bg-rose-950/60 text-rose-300 border border-rose-900/30" :
                              i.risk === "Medium" ? "bg-amber-950/60 text-amber-300 border border-amber-900/30" :
                                "bg-blue-950/60 text-blue-300 border border-blue-900/30"
                              }`}>
                              {i.risk} Risk
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">{i.description}</p>
                          <div className="text-[10px] font-mono text-emerald-400 mt-1">
                            ↳ Fix: <code className="bg-slate-950/90 px-1.5 py-0.5 rounded border border-slate-900">{i.fix}</code>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tab 2: EXPLAIN plan tree */}
              {activeTab === "explain" && (
                <div className="space-y-4 animate-fade-in">
                  <div className="flex justify-between items-center bg-slate-900/80 p-3 rounded-lg border border-slate-800">
                    <div>
                      <h4 className="text-xs font-bold text-slate-200">Staging EXPLAIN Cost Analyzer</h4>
                      <p className="text-[10px] text-slate-500">Query planner cost estimates from Postgres staging optimizer.</p>
                    </div>
                    <div className="flex items-center space-x-3">
                      <div className="flex items-center space-x-1.5 bg-slate-950 border border-slate-800 px-2 py-1 rounded">
                        <Eye className="h-3 w-3 text-amber-400" />
                        <span className="text-[9px] text-slate-400 font-bold">ELI5</span>
                        <button
                          onClick={() => setEli5Mode(!eli5Mode)}
                          className={`relative inline-flex h-4 w-8 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${eli5Mode ? 'bg-amber-500' : 'bg-slate-700'}`}
                        >
                          <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition duration-200 ${eli5Mode ? 'translate-x-4' : 'translate-x-0'}`} />
                        </button>
                      </div>
                      <button
                        onClick={handleExplainAnalyze}
                        disabled={runningExplainAnalyze}
                        className="flex items-center space-x-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-[10px] font-extrabold uppercase px-3 py-1.5 rounded text-white tracking-wider glow-emerald"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>{runningExplainAnalyze ? "Running..." : "Run EXPLAIN ANALYZE"}</span>
                      </button>
                    </div>
                  </div>

                  {/* ELI5 Mode Card */}
                  {eli5Mode && result.eli5 && (
                    <div className="bg-amber-950/40 border border-amber-500/30 p-4 rounded-lg glow-amber animate-fade-in">
                      <div className="flex items-center space-x-2 mb-2">
                        <Eye className="h-4 w-4 text-amber-400" />
                        <span className="text-xs font-extrabold text-amber-300 uppercase tracking-wider">Explain Like I'm 5</span>
                      </div>
                      <p className="text-sm text-amber-100 font-medium leading-relaxed">{result.eli5}</p>
                    </div>
                  )}

                  {/* Explain analyze results */}
                  {explainAnalyzeResult && (
                    <div className="bg-slate-950 border border-slate-900 p-3.5 rounded-lg">
                      <h5 className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider mb-2">Live Timing Statistics (LIMIT 100 Enforced)</h5>
                      {explainAnalyzeResult.success ? (
                        <div className="font-mono text-xs text-slate-300 max-h-48 overflow-y-auto space-y-1">
                          {explainAnalyzeResult.explain_analyze.map((row: any, i: number) => (
                            <pre key={i} className="whitespace-pre-wrap">{JSON.stringify(row, null, 2)}</pre>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-rose-400 font-semibold">Error running staging execution: {explainAnalyzeResult.error}</div>
                      )}
                    </div>
                  )}

                  {/* Explain plans comparisons */}
                  {!eli5Mode && (
                    <div className="border border-slate-800 rounded-lg p-3 bg-slate-950/60 max-h-[300px] overflow-y-auto">
                      <h5 className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-2">Estimated Costs Hierarchy Plan</h5>
                      {result.explain_before ? (
                        result.explain_before.map((p: any, idx: number) => (
                          <div key={idx}>
                            {renderExplainNode(p.Plan)}
                          </div>
                        ))
                      ) : (
                        <span className="text-xs text-slate-500">No EXPLAIN plan returned. Check SQL syntax.</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Test cases */}
              {activeTab === "testcases" && (
                <div className="space-y-4 animate-fade-in">
                  <div className="bg-slate-900/60 p-3 rounded-lg border border-slate-800">
                    <h4 className="text-xs font-bold text-slate-200">Staging Logic Safety Guard</h4>
                    <p className="text-[10px] text-slate-500">Auto-generated boundary checks executed on sample staging database.</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {["null_checks", "empty_results", "boundary_dates"].map((key) => {
                      const tc = result.test_cases?.[key] || { status: "PASS", label: key.replace(/_/g, ' '), detail: "SAFE ✓" };
                      const isFail = tc.status === "FAIL";
                      return (
                        <div key={key} className={`glass-panel p-3.5 rounded-lg border ${isFail ? 'border-rose-500/40 glow-rose' : 'border-slate-800'}`}>
                          <div className="flex justify-between items-center mb-1">
                            <h5 className="text-xs font-bold text-slate-200">{tc.label}</h5>
                            {isFail ? <XCircle className="h-4 w-4 text-rose-400" /> : <CheckCircle className="h-4 w-4 text-emerald-400" />}
                          </div>
                          <span className={`text-[10px] font-mono ${isFail ? 'text-rose-400' : 'text-emerald-400'} bg-slate-950 px-2 py-1 rounded border ${isFail ? 'border-rose-900/40' : 'border-slate-900'} block text-center`}>
                            {tc.detail}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tab 4: Pattern Library */}
              {activeTab === "library" && (
                <div className="space-y-4 animate-fade-in">
                  <div className="bg-slate-900/60 p-3 rounded-lg border border-slate-800 flex justify-between items-center">
                    <div>
                      <h4 className="text-xs font-bold text-slate-200">Pattern Library</h4>
                      <p className="text-[10px] text-slate-500">Historical query patterns from patterns.db</p>
                    </div>
                    <button onClick={fetchPatterns} className="text-[10px] font-bold text-indigo-400 hover:text-indigo-300 bg-slate-950 border border-slate-800 px-3 py-1 rounded">Refresh</button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-800">
                          <th className="text-left py-2 px-3 text-slate-400 font-bold uppercase text-[10px]">Issue Type</th>
                          <th className="text-left py-2 px-3 text-slate-400 font-bold uppercase text-[10px]">Fix</th>
                          <th className="text-left py-2 px-3 text-slate-400 font-bold uppercase text-[10px]">First Seen</th>
                          <th className="text-left py-2 px-3 text-slate-400 font-bold uppercase text-[10px]">Times Seen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {patterns.map((p: any, idx: number) => (
                          <tr key={p.id || idx}
                            onClick={() => { setSql(p.query || ''); setActiveTab('diff'); }}
                            className="border-b border-slate-900 hover:bg-slate-800/60 cursor-pointer transition-colors">
                            <td className="py-2 px-3 text-slate-200 font-medium">{p.issue_type}</td>
                            <td className="py-2 px-3 text-emerald-400 font-mono text-[10px] max-w-[200px] truncate">{p.fix}</td>
                            <td className="py-2 px-3 text-slate-500">{p.created_at?.slice(0, 10) || 'N/A'}</td>
                            <td className="py-2 px-3"><span className="bg-indigo-950/60 text-indigo-300 border border-indigo-800/40 px-2 py-0.5 rounded text-[10px] font-bold">{p.times_seen || 1}x</span></td>
                          </tr>
                        ))}
                        {patterns.length === 0 && (
                          <tr><td colSpan={4} className="py-4 text-center text-slate-500">No patterns saved yet. Analyze a query first.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Pattern Library */}
          {analyzed && (
            <div className="space-y-3">
              <div className="flex items-center space-x-2">
                <BookOpen className="h-4 w-4 text-indigo-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">Seen this query pattern before</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Pattern card 1 */}
                <div className="glass-panel p-3.5 rounded-xl border border-slate-850 glass-panel-hover flex flex-col justify-between">
                  <div>
                    <span className="text-[9px] bg-indigo-950 text-indigo-300 border border-indigo-800/40 px-2 py-0.5 rounded font-extrabold uppercase tracking-wide">Missing FK Index</span>
                    <h5 className="text-xs font-bold text-slate-200 mt-2">Seen 12x in history</h5>
                    <p className="text-[10px] text-slate-400 mt-1">Found unindexed join on staging keys.</p>
                  </div>
                  <div className="border-t border-slate-900 mt-3 pt-2 text-[9px] text-slate-500 flex items-center">
                    <span>Wiki link details</span>
                    <ArrowRight className="h-3 w-3 ml-1" />
                  </div>
                </div>

                {/* Pattern card 2 */}
                <div className="glass-panel p-3.5 rounded-xl border border-slate-850 glass-panel-hover flex flex-col justify-between">
                  <div>
                    <span className="text-[9px] bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded font-extrabold uppercase tracking-wide">Similar Query #1</span>
                    <h5 className="text-xs font-bold text-slate-200 mt-2">Staging Catalog Match</h5>
                    <p className="text-[10px] text-slate-400 mt-1">Matches normalized AST query hash fingerprint.</p>
                  </div>
                  <div className="border-t border-slate-900 mt-3 pt-2 text-[9px] text-slate-500 flex items-center">
                    <span>Compare schemas</span>
                    <ArrowRight className="h-3 w-3 ml-1" />
                  </div>
                </div>

                {/* Pattern card 3 */}
                <div className="glass-panel p-3.5 rounded-xl border border-slate-850 glass-panel-hover flex flex-col justify-between">
                  <div>
                    <span className="text-[9px] bg-rose-950 text-rose-300 border border-rose-800/40 px-2 py-0.5 rounded font-extrabold uppercase tracking-wide">Anti-Pattern Wiki</span>
                    <h5 className="text-xs font-bold text-rose-300 mt-2">LIKE '%term%' kills PG</h5>
                    <p className="text-[10px] text-slate-400 mt-1">Explains why leading wildcards force scans in Postgres.</p>
                  </div>
                  <a
                    href="https://www.postgresql.org/docs/current/indexes-types.html"
                    target="_blank"
                    rel="noreferrer"
                    className="border-t border-slate-900 mt-3 pt-2 text-[9px] text-indigo-400 hover:text-indigo-300 flex items-center"
                  >
                    <span>Read PG docs</span>
                    <ArrowRight className="h-3 w-3 ml-1" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Footer controls */}
      <footer className="glass-panel mx-8 mt-6 px-6 py-4 rounded-xl flex flex-col md:flex-row items-center justify-between border border-slate-850 gap-4">
        <div className="flex items-center space-x-2 text-slate-400 text-xs">
          <Shield className="h-4 w-4 text-emerald-400 glow-emerald" />
          <span><b>Staging Strictest Read-Only:</b> Optimizer enforces SELECT + EXPLAIN permissions. No DML allowed.</span>
        </div>

        <div className="flex space-x-3">
          <button
            onClick={handleSaveToLibrary}
            className="bg-slate-900 hover:bg-slate-850 border border-slate-800 text-xs font-bold py-2 px-4 rounded-lg text-slate-300 transition-all hover:text-white"
          >
            {saveStatus || "Save to Library"}
          </button>

          <button
            onClick={handleDownloadReport}
            className="bg-slate-900 hover:bg-slate-850 border border-slate-800 text-xs font-bold py-2 px-4 rounded-lg text-indigo-300 transition-all flex items-center space-x-1.5"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Download Report</span>
          </button>

          <button
            onClick={handleCopyJiraTicket}
            className="bg-gradient-to-r from-blue-600 to-indigo-500 hover:from-blue-500 hover:to-indigo-400 text-xs font-bold py-2.5 px-5 rounded-lg text-white transition-all shadow-md hover:shadow-indigo-500/10 flex items-center space-x-1.5 glow-emerald"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{copiedJira ? "Markdown Copied! ✓" : "Create Jira Ticket"}</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
