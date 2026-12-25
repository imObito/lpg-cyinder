from __future__ import annotations

import ipaddress
import json
from pathlib import Path
from typing import Literal
from pydantic import BaseModel, Field, field_validator

BACKEND_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = BACKEND_ROOT / "config.json"


def validate_lan_ipv4(value: str) -> str:
    ip = ipaddress.ip_address(value.strip())
    if ip.version != 4:
        raise ValueError("Must be a valid IPv4 address")
    if ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_unspecified:
        raise ValueError("Loopback, link-local, multicast, and unspecified addresses are blocked")
    return str(ip)


class AppSettings(BaseModel):
    mode: Literal["demo", "hardware"] = "demo"
    masterIp: str = "192.168.1.40"
    masterPort: int = Field(default=80, ge=1, le=65535)
    slaveIp: str = "192.168.1.50"
    slavePort: int = Field(default=80, ge=1, le=65535)
    pollIntervalMs: int = Field(default=1500, ge=500, le=30000)
    connectionTimeoutMs: int = Field(default=2000, ge=500, le=10000)
    gasThreshold: int = Field(default=1800, ge=100, le=4095)
    gasWarningThreshold: int = Field(default=1200, ge=50, le=4000)
    fullCylinderWeightG: float = Field(default=29500.0, ge=1000.0, le=100000.0)
    emptyCylinderWeightG: float = Field(default=15300.0, ge=0.0, le=90000.0)
    pressureDisplayValue: float = Field(default=126.0, ge=0.0, le=2000.0)
    pressureUnit: Literal["hPa", "kPa", "psi"] = "hPa"
    pressureJitter: bool = False
    loadCellCalibrationFactor: float = Field(default=420.0, ge=1.0, le=100000.0)
    valveRunMs: int = Field(default=1500, ge=500, le=10000)
    valveMoveTimeoutMs: int = Field(default=4000, ge=1000, le=15000)
    alarmPolicy: Literal["latch", "auto"] = "latch"
    controlApiKey: str = ""

    @field_validator("masterIp", "slaveIp")
    @classmethod
    def check_ip(cls, v: str) -> str:
        return validate_lan_ipv4(v)


def load_settings() -> AppSettings:
    if not CONFIG_PATH.exists():
        defaults = AppSettings()
        save_settings(defaults)
        return defaults
    raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    return AppSettings.model_validate(raw)


def save_settings(settings: AppSettings) -> AppSettings:
    tmp = CONFIG_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(settings.model_dump(), indent=2), encoding="utf-8")
    tmp.replace(CONFIG_PATH)
    return settings
