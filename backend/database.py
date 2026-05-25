import sqlite3
import psycopg2
from psycopg2.extras import RealDictCursor
import os

# PostgreSQL Read-Only Connection Settings
PG_HOST = "127.0.0.1"
PG_PORT = 5432
PG_USER = "query_optimizer_ro"
PG_PASSWORD = "ro_password_123"
PG_DB = "postgres"

# SQLite Pattern Store Settings
SQLITE_PATH = os.path.join(os.path.dirname(__file__), "patterns.db")

def get_pg_connection():
    """Returns a connection to the PostgreSQL database as the read-only user."""
    return psycopg2.connect(
        host=PG_HOST,
        port=PG_PORT,
        user=PG_USER,
        password=PG_PASSWORD,
        dbname=PG_DB
    )

def run_pg_explain(query: str, analyze: bool = False) -> list:
    """
    Runs EXPLAIN (FORMAT JSON) on PostgreSQL as the read-only user.
    If analyze is True, runs EXPLAIN ANALYZE (FORMAT JSON).
    """
    conn = get_pg_connection()
    cursor = conn.cursor()
    try:
        prefix = "EXPLAIN (FORMAT JSON, ANALYZE)" if analyze else "EXPLAIN (FORMAT JSON)"
        # Standard safety check: strip trailing semicolon if present
        clean_query = query.strip().rstrip(";")
        explain_query = f"{prefix} {clean_query};"
        
        cursor.execute(explain_query)
        result = cursor.fetchone()
        return result[0] if result else []
    finally:
        cursor.close()
        conn.close()

def run_pg_query_limited(query: str, limit: int = 100) -> tuple[list[str], list[dict]]:
    """
    Runs a select query as read-only user with an enforced limit, 
    returning (columns, rows).
    """
    conn = get_pg_connection()
    cursor = conn.cursor(cursor_factory=RealDictCursor)
    try:
        # Wrap query in a subquery to guarantee a strict limit is applied
        clean_query = query.strip().rstrip(";")
        limited_query = f"SELECT * FROM ({clean_query}) AS user_query LIMIT {limit};"
        
        cursor.execute(limited_query)
        rows = cursor.fetchall()
        
        # Get column names
        columns = [desc[0] for desc in cursor.description] if cursor.description else []
        return columns, [dict(row) for row in rows]
    finally:
        cursor.close()
        conn.close()

def init_sqlite_db():
    """Initializes the SQLite database for pattern library storage."""
    conn = sqlite3.connect(SQLITE_PATH)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS patterns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            fingerprint TEXT UNIQUE,
            issue_type TEXT,
            fix TEXT,
            query TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    """)
    conn.commit()
    conn.close()

def save_pattern(fingerprint: str, issue_type: str, fix: str, query: str):
    """Saves a query pattern to the SQLite database. Overwrites if fingerprint exists."""
    conn = sqlite3.connect(SQLITE_PATH)
    cursor = conn.cursor()
    try:
        cursor.execute("""
            INSERT OR REPLACE INTO patterns (fingerprint, issue_type, fix, query)
            VALUES (?, ?, ?, ?);
        """, (fingerprint, issue_type, fix, query))
        conn.commit()
    finally:
        conn.close()

def get_similar_patterns(fingerprint: str, limit: int = 3) -> list[dict]:
    """
    Returns up to `limit` similar patterns. In v1 we'll pull the last N patterns
    from SQLite, highlighting if any matches the exact fingerprint.
    """
    conn = sqlite3.connect(SQLITE_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    try:
        # Fetch the exact match if it exists
        cursor.execute("SELECT * FROM patterns WHERE fingerprint = ?;", (fingerprint,))
        exact = cursor.fetchone()
        
        # Fetch other recent patterns
        cursor.execute("SELECT * FROM patterns WHERE fingerprint != ? ORDER BY id DESC LIMIT ?;", (fingerprint, limit))
        others = cursor.fetchall()
        
        results = []
        if exact:
            results.append(dict(exact))
        for row in others:
            if len(results) < limit:
                results.append(dict(row))
        return results
    finally:
        conn.close()

# Initialize the SQLite store when importing this module
init_sqlite_db()
