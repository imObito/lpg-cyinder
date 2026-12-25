from __future__ import annotations

from typing import Optional
from pydantic import BaseModel, Field


class TestConnectionResult(BaseModel):
    ok: bool
    device: str
    ip: str
    port: int
    latencyMs: Optional[int] = None
    message: str
    payload: Optional[dict] = None


class HealthResponse(BaseModel):
    status: str = "ok"
    uptimeSeconds: float
    mode: str
    websocketClients: int


class ControlRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=200)
