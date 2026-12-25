from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal, Optional
from .database import get_conn
from .models import EventRecord, EventSource, Severity


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def log_event(
    category: str,
    description: str,
    severity: Severity = "info",
    source: EventSource = "System",
    device: str = "Gateway",
    mode: Literal["demo", "hardware"] = "demo",
) -> EventRecord:
    ts = now_iso()
    with get_conn() as conn:
        cursor = conn.execute(
            """
            INSERT INTO events (timestamp, category, severity, source, device, description, mode)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (ts, category, severity, source, device, description, mode),
        )
        conn.commit()
        event_id = int(cursor.lastrowid or 0)
    return EventRecord(
        id=event_id,
        timestamp=ts,
        category=category,
        severity=severity,
        source=source,
        device=device,
        description=description,
        mode=mode,
    )


def query_events(
    search: Optional[str] = None,
    category: Optional[str] = None,
    severity: Optional[str] = None,
    mode: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
) -> tuple[list[EventRecord], int]:
    clauses: list[str] = []
    params: list[object] = []

    if search:
        like = f"%{search.strip()}%"
        clauses.append("(description LIKE ? OR category LIKE ? OR device LIKE ?)")
        params.extend([like, like, like])
    if category and category != "all":
        clauses.append("category = ?")
        params.append(category)
    if severity and severity != "all":
        clauses.append("severity = ?")
        params.append(severity)
    if mode and mode != "all":
        clauses.append("mode = ?")
        params.append(mode)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_conn() as conn:
        total = int(
            conn.execute(f"SELECT COUNT(*) FROM events {where_sql}", params).fetchone()[0]
        )
        rows = conn.execute(
            f"SELECT * FROM events {where_sql} ORDER BY id DESC LIMIT ? OFFSET ?",
            [*params, max(1, min(limit, 500)), max(0, offset)],
        ).fetchall()

    items = [
        EventRecord(
            id=int(r["id"]),
            timestamp=r["timestamp"],
            category=r["category"],
            severity=r["severity"],
            source=r["source"],
            device=r["device"],
            description=r["description"],
            mode=r["mode"],
        )
        for r in rows
    ]
    return items, total
