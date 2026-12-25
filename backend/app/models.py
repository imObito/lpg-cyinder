from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel

ValveState = Literal["OPEN", "CLOSED", "MOVING", "UNKNOWN"]
Severity = Literal["info", "warning", "critical"]
EventSource = Literal["Hardware", "Dashboard", "System"]


class DeviceStatus(BaseModel):
    online: bool
    ip: str
    port: int
    lastSeen: Optional[str] = None
    lastError: Optional[str] = None
    latencyMs: Optional[int] = None


class TelemetrySnapshot(BaseModel):
    timestamp: str
    mode: Literal["demo", "hardware"]
    temp: float
    hum: float
    pressure: float
    pressureSource: Literal["AVG_NOMINAL"] = "AVG_NOMINAL"
    weight: float
    gas: int
    gasThreshold: int
    alert: bool
    tripped: bool
    gasAlert: bool
    valve: ValveState
    positionConfirmed: bool = False
    motorRunning: bool = False
    lastValveAction: str = "Booted (no position sensor)"
    valveRunMs: int = 1500
    dhtOk: bool = True
    hx711Ok: bool = True
    bmp280Status: Literal["unavailable"] = "unavailable"
    master: DeviceStatus
    slave: DeviceStatus


class EventRecord(BaseModel):
    id: int
    timestamp: str
    category: str
    severity: Severity
    source: EventSource
    device: str
    description: str
    mode: Literal["demo", "hardware"]


class ControlResponse(BaseModel):
    ok: bool
    message: str
    tripped: bool
    gasAlert: bool
    valve: ValveState
    positionConfirmed: bool = False
