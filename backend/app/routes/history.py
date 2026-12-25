from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Query
from ..database import get_conn
from ..event_logger import query_events

router = APIRouter(tags=["History"])

RANGE_MINUTES = {
    "15m": 15,
    "1h": 60,
    "6h": 360,
    "24h": 1440,
    "7d": 10080,
}


@router.get("/telemetry/history")
async def get_telemetry_history(
    range: str = Query(default="1h", pattern="^(15m|1h|6h|24h|7d)$"),
    limit: int = Query(default=120, ge=1, le=2000),
    mode: Optional[str] = Query(default=None),
) -> dict:
    minutes = RANGE_MINUTES.get(range, 60)
    since_iso = (datetime.now(timezone.utc) - timedelta(minutes=minutes)).isoformat()

    clauses = ["timestamp >= ?"]
    params: list[object] = [since_iso]
    if mode in {"demo", "hardware"}:
        clauses.append("mode = ?")
        params.append(mode)

    where_sql = f"WHERE {' AND '.join(clauses)}"
    with get_conn() as conn:
        rows = conn.execute(
            f"""
            SELECT * FROM (
                SELECT * FROM telemetry {where_sql} ORDER BY id DESC LIMIT ?
            ) sub ORDER BY id ASC
            """,
            [*params, limit],
        ).fetchall()
        total_readings = int(conn.execute("SELECT COUNT(*) FROM telemetry").fetchone()[0])

    items = [
        {
            "id": int(r["id"]),
            "timestamp": r["timestamp"],
            "mode": r["mode"],
            "temp": float(r["temp"]),
            "hum": float(r["hum"]),
            "pressure": float(r["pressure"]),
            "pressureSource": r["pressure_source"],
            "weight": float(r["weight"]),
            "gas": int(r["gas"]),
            "alert": bool(r["alert"]),
            "tripped": bool(r["tripped"]),
            "gasAlert": bool(r["gas_alert"]),
            "valve": r["valve"],
        }
        for r in rows
    ]
    return {"items": items, "count": len(items), "totalStored": total_readings, "range": range}


@router.get("/events")
async def get_events(
    search: Optional[str] = None,
    category: Optional[str] = None,
    severity: Optional[str] = None,
    mode: Optional[str] = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> dict:
    items, total = query_events(search=search, category=category, severity=severity, mode=mode, limit=limit, offset=offset)
    return {"items": [item.model_dump() for item in items], "total": total, "limit": limit, "offset": offset}
