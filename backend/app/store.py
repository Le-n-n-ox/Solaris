"""SQLite storage (stdlib sqlite3) for the Solaris simulation.

Database file: backend/data/solaris.db. Tables per doc section 3.3:
readings, forecasts, allocations, ev_sessions, alerts, config.
"""

from __future__ import annotations

import sqlite3
import time
from pathlib import Path
from typing import Any

DEFAULT_DB = Path(__file__).resolve().parents[1] / "data" / "solaris.db"

_db_path: Path = DEFAULT_DB

SCHEMA = """
CREATE TABLE IF NOT EXISTS readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    sim_hour REAL NOT NULL,
    solar_w REAL NOT NULL,
    soc REAL NOT NULL,
    clinic_w REAL NOT NULL,
    homes_w REAL NOT NULL,
    shops_w REAL NOT NULL,
    ev_w REAL NOT NULL,
    battery_charge_w REAL NOT NULL,
    discharge_w REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS forecasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    horizon_min INTEGER NOT NULL,
    demand_w REAL NOT NULL,
    solar_w REAL NOT NULL,
    model TEXT NOT NULL,
    mae REAL,
    mape REAL
);
CREATE TABLE IF NOT EXISTS allocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    clinic_w REAL NOT NULL,
    homes_w REAL NOT NULL,
    shops_w REAL NOT NULL,
    ev_w REAL NOT NULL,
    battery_charge_w REAL NOT NULL,
    discharge_w REAL NOT NULL,
    headline TEXT NOT NULL,
    reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ev_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts_start REAL NOT NULL,
    ts_end REAL,
    energy_wh REAL NOT NULL DEFAULT 0,
    solar_share REAL,
    state TEXT NOT NULL DEFAULT 'charging'
);
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'info'
);
CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def set_db_path(path: str | Path | None) -> None:
    """Override the database path (tests); None restores the default."""
    global _db_path
    _db_path = DEFAULT_DB if path is None else Path(path)


def db_path() -> Path:
    return _db_path


def _connect() -> sqlite3.Connection:
    _db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(_db_path))
    conn.row_factory = sqlite3.Row
    return conn


def init_db(path: str | Path | None = None) -> Path:
    """Create the database file and tables; returns the path used."""
    if path is not None:
        set_db_path(path)
    with _connect() as conn:
        conn.executescript(SCHEMA)
    return _db_path


def insert_reading(
    ts: float,
    sim_hour: float,
    solar_w: float,
    soc: float,
    clinic_w: float,
    homes_w: float,
    shops_w: float,
    ev_w: float,
    battery_charge_w: float,
    discharge_w: float,
) -> int:
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO readings (ts, sim_hour, solar_w, soc, clinic_w, homes_w,"
            " shops_w, ev_w, battery_charge_w, discharge_w)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (ts, sim_hour, solar_w, soc, clinic_w, homes_w, shops_w, ev_w,
             battery_charge_w, discharge_w),
        )
        return int(cur.lastrowid)


def recent_readings(limit: int = 1800) -> list[dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM readings ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in reversed(rows)]


def readings_since(since_ts: float, limit: int = 5000) -> list[dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM readings WHERE ts >= ? ORDER BY id ASC LIMIT ?",
            (since_ts, limit),
        ).fetchall()
    return [dict(r) for r in rows]


def insert_allocation(
    ts: float,
    clinic_w: float,
    homes_w: float,
    shops_w: float,
    ev_w: float,
    battery_charge_w: float,
    discharge_w: float,
    headline: str,
    reason: str,
) -> int:
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO allocations (ts, clinic_w, homes_w, shops_w, ev_w,"
            " battery_charge_w, discharge_w, headline, reason)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (ts, clinic_w, homes_w, shops_w, ev_w, battery_charge_w,
             discharge_w, headline, reason),
        )
        return int(cur.lastrowid)


def latest_allocation() -> dict[str, Any] | None:
    with _connect() as conn:
        row = conn.execute(
            "SELECT * FROM allocations ORDER BY id DESC LIMIT 1"
        ).fetchone()
    return dict(row) if row else None


def insert_alert(ts: float, kind: str, message: str, level: str = "info") -> int:
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO alerts (ts, kind, message, level) VALUES (?, ?, ?, ?)",
            (ts, kind, message, level),
        )
        return int(cur.lastrowid)


def recent_alerts(limit: int = 50) -> list[dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM alerts ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]


def insert_forecast(
    ts: float,
    horizon_min: int,
    demand_w: float,
    solar_w: float,
    model: str,
    mae: float | None = None,
    mape: float | None = None,
) -> int:
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO forecasts (ts, horizon_min, demand_w, solar_w, model, mae, mape)"
            " VALUES (?, ?, ?, ?, ?, ?, ?)",
            (ts, horizon_min, demand_w, solar_w, model, mae, mape),
        )
        return int(cur.lastrowid)


def start_ev_session(ts_start: float | None = None) -> int:
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO ev_sessions (ts_start, state) VALUES (?, 'charging')",
            (time.time() if ts_start is None else ts_start,),
        )
        return int(cur.lastrowid)


def update_ev_session(
    session_id: int,
    energy_wh: float,
    state: str,
    solar_share: float | None = None,
    ts_end: float | None = None,
) -> None:
    with _connect() as conn:
        conn.execute(
            "UPDATE ev_sessions SET energy_wh = ?, state = ?, solar_share = ?,"
            " ts_end = COALESCE(?, ts_end) WHERE id = ?",
            (energy_wh, state, solar_share, ts_end, session_id),
        )


def latest_ev_session() -> dict[str, Any] | None:
    with _connect() as conn:
        row = conn.execute(
            "SELECT * FROM ev_sessions ORDER BY id DESC LIMIT 1"
        ).fetchone()
    return dict(row) if row else None


def get_config(key: str, default: str | None = None) -> str | None:
    with _connect() as conn:
        row = conn.execute(
            "SELECT value FROM config WHERE key = ?", (key,)
        ).fetchone()
    return row["value"] if row else default


def set_config(key: str, value: str) -> None:
    with _connect() as conn:
        conn.execute(
            "INSERT INTO config (key, value) VALUES (?, ?)"
            " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )
