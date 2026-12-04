import os
import shutil
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
BUNDLED_DB_PATH = BASE_DIR / "database" / "eduassist.db"
SCHEMA_PATH = BASE_DIR / "database" / "schema.sql"

if os.environ.get("VERCEL") or not os.access(BASE_DIR / "database", os.W_OK):
    DB_PATH = Path("/tmp/eduassist.db")
    if not DB_PATH.exists() and BUNDLED_DB_PATH.exists():
        shutil.copyfile(BUNDLED_DB_PATH, DB_PATH)
else:
    DB_PATH = BUNDLED_DB_PATH


def get_connection():
    """Return a SQLite connection with row_factory set to sqlite3.Row."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db():
    """Initialize database schema from database/schema.sql."""
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        schema_sql = f.read()
    conn = get_connection()
    try:
        conn.executescript(schema_sql)
        conn.commit()
    finally:
        conn.close()


def rows_to_dicts(rows):
    """Convert sqlite3.Row list into plain dicts."""
    return [dict(r) for r in rows]


def row_to_dict(row):
    """Convert single sqlite3.Row into dict or None."""
    return dict(row) if row is not None else None


def log_audit(conn, actor_name, actor_role, action, target_type, target_id, details):
    """Insert an audit log record for Human-in-the-Loop traceability."""
    conn.execute(
        """
        INSERT INTO audit_logs (actor_name, actor_role, action, target_type, target_id, details)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (actor_name, actor_role, action, target_type, target_id, details),
    )
