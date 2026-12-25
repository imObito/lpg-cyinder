from __future__ import annotations

import hmac
from typing import Optional
from fastapi import APIRouter, Header, HTTPException
from ..esp32_client import esp32_client
from ..event_logger import log_event
from ..models import ControlResponse
from ..schemas import ControlRequest
from ..simulation import simulator
from ..telemetry import telemetry_service

router = APIRouter(tags=["Control"])


def _verify_api_key(x_api_key: Optional[str]) -> None:
    expected = telemetry_service.settings.controlApiKey.strip()
    if not expected:
        return
    if not x_api_key or not hmac.compare_digest(x_api_key, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key header for control commands")


@router.post("/control/trip", response_model=ControlResponse)
async def trigger_trip(
    body: Optional[ControlRequest] = None,
    x_api_key: Optional[str] = Header(default=None),
) -> ControlResponse:
    _verify_api_key(x_api_key)
    settings = telemetry_service.settings
    if settings.mode == "demo":
        ok, msg = simulator.command_trip(settings.valveRunMs)
        snap = await telemetry_service.poll_once()
        log_event("Manual trip", msg, "critical", "Dashboard", "Slave RX", "demo")
        return ControlResponse(ok=ok, message=msg, tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)

    code, data, err = await esp32_client.post_slave_command(
        settings.slaveIp, settings.slavePort, "/trip", settings.connectionTimeoutMs
    )
    if code == 0 or code >= 400:
        raise HTTPException(status_code=502, detail=f"Slave trip failed: {err or data or f'HTTP {code}'}")
    telemetry_service._last_valve_action = "Emergency trip closed valve"
    snap = await telemetry_service.poll_once()
    log_event("Manual trip", "Emergency trip confirmed by Slave RX.", "critical", "Dashboard", "Slave RX", "hardware")
    return ControlResponse(ok=True, message="Emergency trip confirmed by Slave RX.", tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)


@router.post("/control/reset", response_model=ControlResponse)
async def trigger_reset(
    body: Optional[ControlRequest] = None,
    x_api_key: Optional[str] = Header(default=None),
) -> ControlResponse:
    _verify_api_key(x_api_key)
    settings = telemetry_service.settings
    if settings.mode == "demo":
        ok, msg = simulator.command_reset(settings.valveRunMs)
        if not ok:
            log_event("Software reset", f"REJECTED: {msg}", "warning", "Dashboard", "Slave RX", "demo")
            raise HTTPException(status_code=409, detail=msg)
        snap = await telemetry_service.poll_once()
        log_event("Software reset", msg, "info", "Dashboard", "Slave RX", "demo")
        return ControlResponse(ok=True, message=msg, tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)

    if telemetry_service.latest and telemetry_service.latest.gasAlert:
        raise HTTPException(status_code=409, detail="Reset rejected: gas concentration is above safe threshold.")

    code, data, err = await esp32_client.post_slave_command(
        settings.slaveIp, settings.slavePort, "/reset", settings.connectionTimeoutMs
    )
    if code == 409:
        detail = (data or {}).get("message", "Reset rejected by Slave RX safety interlock.")
        raise HTTPException(status_code=409, detail=detail)
    if code == 0 or code >= 400:
        raise HTTPException(status_code=502, detail=f"Slave reset failed: {err or data or f'HTTP {code}'}")
    telemetry_service._last_valve_action = "System reset opened valve"
    snap = await telemetry_service.poll_once()
    log_event("Software reset", "System reset confirmed by Slave RX.", "info", "Dashboard", "Slave RX", "hardware")
    return ControlResponse(ok=True, message="System reset confirmed by Slave RX.", tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)


@router.post("/control/valve/open", response_model=ControlResponse)
async def valve_open(x_api_key: Optional[str] = Header(default=None)) -> ControlResponse:
    _verify_api_key(x_api_key)
    settings = telemetry_service.settings
    if settings.mode == "demo":
        ok, msg = simulator.command_valve_open(settings.valveRunMs)
        if not ok:
            raise HTTPException(status_code=409, detail=msg)
        snap = await telemetry_service.poll_once()
        return ControlResponse(ok=True, message=msg, tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)

    code, data, err = await esp32_client.post_slave_command(
        settings.slaveIp, settings.slavePort, "/valve/open", settings.connectionTimeoutMs
    )
    if code == 409:
        raise HTTPException(status_code=409, detail=(data or {}).get("message", "Valve open rejected by safety interlock."))
    if code == 0 or code >= 400:
        raise HTTPException(status_code=502, detail=f"Valve open failed: {err or f'HTTP {code}'}")
    telemetry_service._last_valve_action = "Manual valve open commanded"
    snap = await telemetry_service.poll_once()
    return ControlResponse(ok=True, message="Valve open commanded (no position feedback sensor).", tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)


@router.post("/control/valve/close", response_model=ControlResponse)
async def valve_close(x_api_key: Optional[str] = Header(default=None)) -> ControlResponse:
    _verify_api_key(x_api_key)
    settings = telemetry_service.settings
    if settings.mode == "demo":
        ok, msg = simulator.command_valve_close(settings.valveRunMs)
        snap = await telemetry_service.poll_once()
        return ControlResponse(ok=ok, message=msg, tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)

    code, data, err = await esp32_client.post_slave_command(
        settings.slaveIp, settings.slavePort, "/valve/close", settings.connectionTimeoutMs
    )
    if code == 0 or code >= 400:
        raise HTTPException(status_code=502, detail=f"Valve close failed: {err or f'HTTP {code}'}")
    telemetry_service._last_valve_action = "Manual valve close commanded"
    snap = await telemetry_service.poll_once()
    return ControlResponse(ok=True, message="Valve close commanded (no position feedback sensor).", tripped=snap.tripped, gasAlert=snap.gasAlert, valve=snap.valve)


@router.post("/demo/start")
async def demo_start() -> dict:
    updated = telemetry_service.settings.model_copy(update={"mode": "demo"})
    telemetry_service.update_settings(updated)
    simulator.running = True
    snap = await telemetry_service.poll_once()
    return {"ok": True, "mode": "demo", "telemetry": snap.model_dump()}


@router.post("/demo/stop")
async def demo_stop() -> dict:
    simulator.clear_gas_leak()
    updated = telemetry_service.settings.model_copy(update={"mode": "hardware"})
    telemetry_service.update_settings(updated)
    snap = await telemetry_service.poll_once()
    return {"ok": True, "mode": "hardware", "telemetry": snap.model_dump()}


@router.post("/demo/gas-leak")
async def demo_gas_leak() -> dict:
    if telemetry_service.settings.mode != "demo":
        raise HTTPException(status_code=400, detail="Gas leak simulation is only allowed in DEMO mode to protect live hardware.")
    simulator.trigger_gas_leak(telemetry_service.settings.gasThreshold)
    snap = await telemetry_service.poll_once()
    return {"ok": True, "message": "Simulated gas leak triggered (isolated from real hardware).", "telemetry": snap.model_dump()}


@router.post("/demo/reset")
async def demo_reset() -> dict:
    if telemetry_service.settings.mode != "demo":
        raise HTTPException(status_code=400, detail="Demo reset is only allowed in DEMO mode.")
    simulator.reset()
    snap = await telemetry_service.poll_once()
    log_event("Software reset", "Demo state reset to safe nominal values.", "info", "Dashboard", "Gateway", "demo")
    return {"ok": True, "message": "Demo state reset.", "telemetry": snap.model_dump()}
