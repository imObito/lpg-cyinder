from __future__ import annotations

import csv
import io
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from ..database import get_conn

router = APIRouter(tags=["Export"])


@router.get("/export/csv")
async def export_csv() -> StreamingResponse:
    def generate():
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "timestamp", "mode", "temp_c", "humidity_pct", "pressure",
            "pressure_source", "weight_g", "gas_adc", "alert", "tripped",
            "gas_alert", "valve", "master_online", "slave_online",
        ])
        yield buf.getvalue()
        buf.seek(0)
        buf.truncate(0)

        with get_conn() as conn:
            cursor = conn.execute("SELECT * FROM telemetry ORDER BY id ASC")
            for r in cursor:
                writer.writerow([
                    r["timestamp"], r["mode"], r["temp"], r["hum"], r["pressure"],
                    r["pressure_source"], r["weight"], r["gas"], r["alert"], r["tripped"],
                    r["gas_alert"], r["valve"], r["master_online"], r["slave_online"],
                ])
                yield buf.getvalue()
                buf.seek(0)
                buf.truncate(0)

    return StreamingResponse(
        generate(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="cylinder-guard-telemetry.csv"'},
    )
