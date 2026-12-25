from __future__ import annotations

import asyncio
import time
from typing import Optional
from .config import AppSettings, load_settings, save_settings
from .database import get_conn
from .esp32_client import esp32_client
from .event_logger import log_event, now_iso
from .models import DeviceStatus, TelemetrySnapshot, ValveState
from .simulation import simulator
from .websocket_manager import ws_manager


class TelemetryService:
    def __init__(self) -> None:
        self.settings: AppSettings = load_settings()
        self.latest: Optional[TelemetrySnapshot] = None
        self.started_at = time.monotonic()
        self._task: Optional[asyncio.Task] = None
        self._stop_event = asyncio.Event()
        self._last_master_online: Optional[bool] = None
        self._last_slave_online: Optional[bool] = None
        self._last_gas_alert = False
        self._last_tripped = False
        self._last_valve: ValveState = "UNKNOWN"
        self._last_valve_action = "Booted (no position sensor)"
        self._master_last_seen: Optional[str] = None
        self._slave_last_seen: Optional[str] = None

    def _record_telemetry(self, snap: TelemetrySnapshot) -> None:
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO telemetry (
                    timestamp, mode, temp, hum, pressure, pressure_source,
                    weight, gas, alert, tripped, gas_alert, valve,
                    master_online, slave_online
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    snap.timestamp,
                    snap.mode,
                    snap.temp,
                    snap.hum,
                    snap.pressure,
                    snap.pressureSource,
                    snap.weight,
                    snap.gas,
                    1 if snap.alert else 0,
                    1 if snap.tripped else 0,
                    1 if snap.gasAlert else 0,
                    snap.valve,
                    1 if snap.master.online else 0,
                    1 if snap.slave.online else 0,
                ),
            )
            conn.commit()

    def _detect_transitions(self, snap: TelemetrySnapshot) -> None:
        src = "System" if snap.mode == "demo" else "Hardware"
        if snap.gasAlert and not self._last_gas_alert:
            log_event(
                "Gas leak detected",
                f"MQ-6 reading reached {snap.gas} ADC (threshold {snap.gasThreshold} ADC).",
                "critical",
                src,
                "Master TX",
                snap.mode,
            )
        elif not snap.gasAlert and self._last_gas_alert:
            log_event(
                "Gas level returned to safe",
                f"MQ-6 reading returned to {snap.gas} ADC below threshold.",
                "info",
                src,
                "Master TX",
                snap.mode,
            )

        if snap.tripped and not self._last_tripped and snap.gasAlert:
            log_event(
                "Automatic trip",
                "Safety relay tripped and valve closing commanded due to gas alert.",
                "critical",
                src,
                "Slave RX",
                snap.mode,
            )

        if snap.valve != self._last_valve:
            if snap.valve == "CLOSED":
                log_event("Valve closed", "Commanded valve close completed (no position feedback sensor).", "warning", src, "Slave RX", snap.mode)
            elif snap.valve == "OPEN":
                log_event("Valve opened", "Commanded valve open completed (no position feedback sensor).", "info", src, "Slave RX", snap.mode)
            elif snap.valve == "MOVING":
                log_event("Valve movement", "L298N valve actuator motor energized.", "info", src, "Slave RX", snap.mode)

        if snap.mode == "hardware":
            if self._last_master_online is True and not snap.master.online:
                log_event("Master disconnected", f"Lost contact with Master TX at {snap.master.ip}:{snap.master.port}.", "warning", "System", "Master TX", snap.mode)
            elif self._last_master_online is False and snap.master.online:
                log_event("Device reconnected", f"Master TX reconnected at {snap.master.ip}:{snap.master.port}.", "info", "System", "Master TX", snap.mode)

            if self._last_slave_online is True and not snap.slave.online:
                log_event("Slave disconnected", f"Lost contact with Slave RX at {snap.slave.ip}:{snap.slave.port}.", "warning", "System", "Slave RX", snap.mode)
            elif self._last_slave_online is False and snap.slave.online:
                log_event("Device reconnected", f"Slave RX reconnected at {snap.slave.ip}:{snap.slave.port}.", "info", "System", "Slave RX", snap.mode)

        self._last_gas_alert = snap.gasAlert
        self._last_tripped = snap.tripped
        self._last_valve = snap.valve
        self._last_master_online = snap.master.online
        self._last_slave_online = snap.slave.online

    async def poll_once(self) -> TelemetrySnapshot:
        if self.settings.mode == "demo":
            snap = simulator.step(self.settings)
        else:
            m_ok, m_data, m_lat, m_err = await esp32_client.get_master_status(
                self.settings.masterIp, self.settings.masterPort, self.settings.connectionTimeoutMs
            )
            s_ok, s_data, s_lat, s_err = await esp32_client.get_slave_status(
                self.settings.slaveIp, self.settings.slavePort, self.settings.connectionTimeoutMs
            )
            ts = now_iso()
            if m_ok:
                self._master_last_seen = ts
            if s_ok:
                self._slave_last_seen = ts

            temp = float(m_data.get("temp", 0.0)) if m_data else 0.0
            hum = float(m_data.get("hum", 0.0)) if m_data else 0.0
            weight = float(m_data.get("weight", 0.0)) if m_data else 0.0
            gas = int(m_data.get("gas", 0)) if m_data else 0
            pressure = float(self.settings.pressureDisplayValue)
            if self.settings.pressureJitter and m_data and "pressure" in m_data:
                pressure = float(m_data.get("pressure", pressure))

            tripped = bool(s_data.get("tripped", False)) if s_data else False
            gas_alert = bool((m_data and m_data.get("alert")) or (s_data and s_data.get("gasAlert")))
            valve_raw = str(s_data.get("valve", "UNKNOWN")).upper() if s_data else "UNKNOWN"
            valve: ValveState = valve_raw if valve_raw in {"OPEN", "CLOSED", "MOVING", "UNKNOWN"} else "UNKNOWN"
            sensors = m_data.get("sensors", {}) if m_data else {}

            snap = TelemetrySnapshot(
                timestamp=ts,
                mode="hardware",
                temp=round(temp, 1),
                hum=round(hum, 1),
                pressure=round(pressure, 1),
                pressureSource="AVG_NOMINAL",
                weight=round(weight, 1),
                gas=gas,
                gasThreshold=self.settings.gasThreshold,
                alert=tripped or gas_alert,
                tripped=tripped,
                gasAlert=gas_alert,
                valve=valve,
                positionConfirmed=False,
                motorRunning=bool(s_data.get("motorRunning", False)) if s_data else False,
                lastValveAction=self._last_valve_action,
                valveRunMs=self.settings.valveRunMs,
                dhtOk=bool(sensors.get("dhtOk", m_ok)),
                hx711Ok=bool(sensors.get("hx711Ok", m_ok)),
                bmp280Status="unavailable",
                master=DeviceStatus(
                    online=m_ok,
                    ip=self.settings.masterIp,
                    port=self.settings.masterPort,
                    lastSeen=self._master_last_seen,
                    lastError=m_err,
                    latencyMs=m_lat if m_ok else None,
                ),
                slave=DeviceStatus(
                    online=s_ok,
                    ip=self.settings.slaveIp,
                    port=self.settings.slavePort,
                    lastSeen=self._slave_last_seen,
                    lastError=s_err,
                    latencyMs=s_lat if s_ok else None,
                ),
            )

        self.latest = snap
        self._detect_transitions(snap)
        self._record_telemetry(snap)
        await ws_manager.broadcast_json({"type": "telemetry", "data": snap.model_dump()})
        return snap

    async def start(self) -> None:
        self._stop_event.clear()
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task:
            await self._task

    async def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self.poll_once()
            except Exception as exc:
                log_event("Sensor error", f"Polling cycle error: {str(exc)[:140]}", "warning", "System", "Gateway", self.settings.mode)
            interval = max(0.5, self.settings.pollIntervalMs / 1000.0)
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=interval)
            except asyncio.TimeoutError:
                pass

    def update_settings(self, new_settings: AppSettings) -> AppSettings:
        old_mode = self.settings.mode
        self.settings = save_settings(new_settings)
        if old_mode != self.settings.mode:
            log_event(
                "Configuration updated",
                f"Switched operating mode from {old_mode.upper()} to {self.settings.mode.upper()}.",
                "info",
                "Dashboard",
                "Gateway",
                self.settings.mode,
            )
        else:
            log_event(
                "Configuration updated",
                f"Saved settings (Gas threshold {self.settings.gasThreshold} ADC, Valve duration {self.settings.valveRunMs} ms).",
                "info",
                "Dashboard",
                "Gateway",
                self.settings.mode,
            )
        return self.settings


telemetry_service = TelemetryService()
