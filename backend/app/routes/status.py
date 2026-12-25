from __future__ import annotations

import time
from fastapi import APIRouter
from ..telemetry import telemetry_service
from ..websocket_manager import ws_manager
from ..schemas import HealthResponse

router = APIRouter(tags=["Status"])


@router.get("/health", response_model=HealthResponse)
async def get_health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        uptimeSeconds=round(time.monotonic() - telemetry_service.started_at, 1),
        mode=telemetry_service.settings.mode,
        websocketClients=ws_manager.client_count,
    )


@router.get("/status")
async def get_status() -> dict:
    snap = telemetry_service.latest or await telemetry_service.poll_once()
    return {
        "mode": snap.mode,
        "master": snap.master.model_dump(),
        "slave": snap.slave.model_dump(),
        "alert": snap.alert,
        "tripped": snap.tripped,
        "gasAlert": snap.gasAlert,
        "valve": snap.valve,
        "positionConfirmed": snap.positionConfirmed,
        "timestamp": snap.timestamp,
    }


@router.get("/telemetry")
async def get_telemetry() -> dict:
    snap = telemetry_service.latest or await telemetry_service.poll_once()
    return snap.model_dump()
