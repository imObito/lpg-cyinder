from __future__ import annotations

import time
import httpx
from typing import Any, Optional
from .config import validate_lan_ipv4


class ESP32Client:
    """Async HTTP gateway client for Master TX and Slave RX ESP32 devices."""

    def _base_url(self, ip: str, port: int) -> str:
        safe_ip = validate_lan_ipv4(ip)
        safe_port = max(1, min(int(port), 65535))
        return f"http://{safe_ip}:{safe_port}"

    async def get_master_status(
        self, ip: str, port: int, timeout_ms: int
    ) -> tuple[bool, Optional[dict[str, Any]], int, Optional[str]]:
        url = f"{self._base_url(ip, port)}/status"
        t0 = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=timeout_ms / 1000.0) as client:
                resp = await client.get(url)
                latency = int((time.monotonic() - t0) * 1000)
                if resp.status_code != 200:
                    return False, None, latency, f"HTTP {resp.status_code}"
                return True, resp.json(), latency, None
        except Exception as exc:
            latency = int((time.monotonic() - t0) * 1000)
            return False, None, latency, str(exc)[:140]

    async def get_slave_status(
        self, ip: str, port: int, timeout_ms: int
    ) -> tuple[bool, Optional[dict[str, Any]], int, Optional[str]]:
        url = f"{self._base_url(ip, port)}/status"
        t0 = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=timeout_ms / 1000.0) as client:
                resp = await client.get(url)
                latency = int((time.monotonic() - t0) * 1000)
                if resp.status_code != 200:
                    return False, None, latency, f"HTTP {resp.status_code}"
                return True, resp.json(), latency, None
        except Exception as exc:
            latency = int((time.monotonic() - t0) * 1000)
            return False, None, latency, str(exc)[:140]

    async def post_slave_command(
        self, ip: str, port: int, path: str, timeout_ms: int
    ) -> tuple[int, Optional[dict[str, Any]], Optional[str]]:
        allowed = {"/trip", "/reset", "/valve/open", "/valve/close"}
        if path not in allowed:
            raise ValueError(f"Unsupported slave control path: {path}")
        url = f"{self._base_url(ip, port)}{path}"
        try:
            async with httpx.AsyncClient(timeout=timeout_ms / 1000.0) as client:
                resp = await client.post(url)
                try:
                    data = resp.json()
                except Exception:
                    data = {}
                return resp.status_code, data, None
        except Exception as exc:
            return 0, None, str(exc)[:140]

    async def push_device_config(
        self, ip: str, port: int, payload: dict[str, Any], timeout_ms: int
    ) -> tuple[bool, Optional[str]]:
        url = f"{self._base_url(ip, port)}/config"
        try:
            async with httpx.AsyncClient(timeout=timeout_ms / 1000.0) as client:
                resp = await client.post(url, json=payload)
                if resp.status_code >= 400:
                    return False, f"HTTP {resp.status_code}"
                return True, None
        except Exception as exc:
            return False, str(exc)[:140]


esp32_client = ESP32Client()
