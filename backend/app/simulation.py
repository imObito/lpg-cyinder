from __future__ import annotations

import random
import time
from .config import AppSettings
from .models import DeviceStatus, TelemetrySnapshot, ValveState
from .event_logger import now_iso


class DemoSimulator:
    """Isolated realistic simulation engine — never sends commands to physical ESP32 hardware."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.temp = 27.6
        self.hum = 54.0
        self.weight = 24980.0
        self.gas = 395.0
        self.leak_active = False
        self.tripped = False
        self.gas_alert = False
        self.valve: ValveState = "OPEN"
        self.motor_target: ValveState = "OPEN"
        self.motor_until: float = 0.0
        self.last_valve_action = "Opened at startup (simulated)"
        self.running = True

    def trigger_gas_leak(self, threshold: int) -> None:
        self.leak_active = True
        self.gas = max(float(threshold) + 420.0, 2240.0)
        self.gas_alert = True
        self.tripped = True
        self._start_valve_move("CLOSED", "Auto-closed on simulated gas leak", 1500)

    def clear_gas_leak(self) -> None:
        self.leak_active = False
        self.gas = 410.0
        self.gas_alert = False

    def _start_valve_move(self, target: ValveState, reason: str, duration_ms: int) -> None:
        self.valve = "MOVING"
        self.motor_target = target
        self.motor_until = time.monotonic() + (duration_ms / 1000.0)
        self.last_valve_action = reason

    def command_trip(self, duration_ms: int) -> tuple[bool, str]:
        self.tripped = True
        self._start_valve_move("CLOSED", "Emergency trip closed valve (simulated)", duration_ms)
        return True, "Emergency trip latched (demo mode). Valve closing commanded."

    def command_reset(self, duration_ms: int) -> tuple[bool, str]:
        if self.gas_alert or self.leak_active:
            return False, "Reset rejected: gas concentration is still above safe threshold."
        self.tripped = False
        self._start_valve_move("OPEN", "System reset opened valve (simulated)", duration_ms)
        return True, "System reset confirmed (demo mode). Valve opening commanded."

    def command_valve_open(self, duration_ms: int) -> tuple[bool, str]:
        if self.tripped or self.gas_alert or self.leak_active:
            return False, "Valve open rejected by safety interlock (trip or gas alert active)."
        if self.valve == "MOVING":
            return False, "Valve motor is already moving."
        self._start_valve_move("OPEN", "Manual open command (simulated)", duration_ms)
        return True, "Valve opening commanded (demo mode)."

    def command_valve_close(self, duration_ms: int) -> tuple[bool, str]:
        if self.valve == "MOVING" and self.motor_target == "CLOSED":
            return True, "Valve is already closing (demo mode)."
        self._start_valve_move("CLOSED", "Manual close command (simulated)", duration_ms)
        return True, "Valve closing commanded (demo mode)."

    def step(self, settings: AppSettings) -> TelemetrySnapshot:
        now = time.monotonic()
        if self.valve == "MOVING" and now >= self.motor_until:
            self.valve = self.motor_target

        # Gentle realistic drifts
        self.temp = max(18.0, min(42.0, self.temp + random.uniform(-0.15, 0.15)))
        self.hum = max(30.0, min(85.0, self.hum + random.uniform(-0.4, 0.4)))
        if not self.tripped and self.valve == "OPEN":
            self.weight = max(settings.emptyCylinderWeightG, self.weight - random.uniform(0.0, 0.4))

        if self.leak_active:
            target_gas = max(settings.gasThreshold + 480, 2320)
            self.gas = max(settings.gasThreshold + 120, min(3900.0, self.gas + random.uniform(-35, 55)))
            if self.gas < target_gas - 200:
                self.gas += 110
        else:
            self.gas = max(220.0, min(720.0, self.gas + random.uniform(-22, 22) + (415.0 - self.gas) * 0.08))

        gas_int = int(round(self.gas))
        self.gas_alert = gas_int >= settings.gasThreshold
        if self.gas_alert and not self.tripped:
            self.tripped = True
            self._start_valve_move("CLOSED", "Auto-closed on gas threshold breach", settings.valveRunMs)

        pressure = float(settings.pressureDisplayValue)
        if settings.pressureJitter:
            pressure += random.uniform(-0.2, 0.2)

        ts = now_iso()
        return TelemetrySnapshot(
            timestamp=ts,
            mode="demo",
            temp=round(self.temp, 1),
            hum=round(self.hum, 1),
            pressure=round(pressure, 1),
            pressureSource="AVG_NOMINAL",
            weight=round(self.weight, 1),
            gas=gas_int,
            gasThreshold=settings.gasThreshold,
            alert=self.gas_alert or self.tripped,
            tripped=self.tripped,
            gasAlert=self.gas_alert,
            valve=self.valve,
            positionConfirmed=False,
            motorRunning=self.valve == "MOVING",
            lastValveAction=self.last_valve_action,
            valveRunMs=settings.valveRunMs,
            dhtOk=True,
            hx711Ok=True,
            bmp280Status="unavailable",
            master=DeviceStatus(
                online=True,
                ip=settings.masterIp,
                port=settings.masterPort,
                lastSeen=ts,
                latencyMs=random.randint(12, 28),
            ),
            slave=DeviceStatus(
                online=True,
                ip=settings.slaveIp,
                port=settings.slavePort,
                lastSeen=ts,
                latencyMs=random.randint(10, 24),
            ),
        )


simulator = DemoSimulator()
