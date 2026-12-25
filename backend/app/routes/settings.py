from __future__ import annotations

from fastapi import APIRouter
from ..config import AppSettings
from ..esp32_client import esp32_client
from ..schemas import TestConnectionResult
from ..telemetry import telemetry_service

router = APIRouter(tags=["Settings"])


@router.get("/settings", response_model=AppSettings)
async def get_settings() -> AppSettings:
    return telemetry_service.settings


@router.put("/settings", response_model=AppSettings)
async def put_settings(payload: AppSettings) -> AppSettings:
    saved = telemetry_service.update_settings(payload)
    if saved.mode == "hardware":
        # Best-effort runtime sync to ESP32 devices (never blocks or crashes if offline)
        await esp32_client.push_device_config(
            saved.masterIp,
            saved.masterPort,
            {
                "threshold": saved.gasThreshold,
                "calibrationFactor": saved.loadCellCalibrationFactor,
                "avgPressure": saved.pressureDisplayValue,
                "pressureJitter": saved.pressureJitter,
            },
            saved.connectionTimeoutMs,
        )
        await esp32_client.push_device_config(
            saved.slaveIp,
            saved.slavePort,
            {"valveRunMs": saved.valveRunMs},
            saved.connectionTimeoutMs,
        )
    return saved


@router.post("/settings/test-master", response_model=TestConnectionResult)
async def test_master() -> TestConnectionResult:
    s = telemetry_service.settings
    if s.mode == "demo":
        return TestConnectionResult(
            ok=True, device="Master TX (Demo)", ip=s.masterIp, port=s.masterPort,
            latencyMs=18, message="Simulated Master TX link healthy. Switch to Hardware mode to test physical ESP32."
        )
    ok, data, lat, err = await esp32_client.get_master_status(s.masterIp, s.masterPort, s.connectionTimeoutMs)
    return TestConnectionResult(
        ok=ok, device="Master TX", ip=s.masterIp, port=s.masterPort,
        latencyMs=lat if ok else None,
        message="Master TX responded with valid telemetry." if ok else f"Connection failed: {err}",
        payload=data,
    )


@router.post("/settings/test-slave", response_model=TestConnectionResult)
async def test_slave() -> TestConnectionResult:
    s = telemetry_service.settings
    if s.mode == "demo":
        return TestConnectionResult(
            ok=True, device="Slave RX (Demo)", ip=s.slaveIp, port=s.slavePort,
            latencyMs=15, message="Simulated Slave RX link healthy. Switch to Hardware mode to test physical ESP32."
        )
    ok, data, lat, err = await esp32_client.get_slave_status(s.slaveIp, s.slavePort, s.connectionTimeoutMs)
    return TestConnectionResult(
        ok=ok, device="Slave RX", ip=s.slaveIp, port=s.slavePort,
        latencyMs=lat if ok else None,
        message="Slave RX responded with valid status." if ok else f"Connection failed: {err}",
        payload=data,
    )
