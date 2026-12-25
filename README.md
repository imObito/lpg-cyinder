# CYLINDER GUARD — Dual-ESP32 Smart LPG Monitoring & Motorized Valve Control

Production-quality local IoT safety platform combining two ESP32 microcontrollers, a persistent backend gateway with WebSockets, and a responsive dark-mode React monitoring dashboard.

> **Important Safety Disclaimer:** This dashboard and firmware are a supervisory monitoring interface and do **not** replace certified physical LPG leak detectors, pressure regulators, or manual shutoff valves. Physical emergency buttons on Slave RX (GPIO 22 / 23) operate independently of Wi-Fi and software.

## Project Structure

- `tx.ino` — Updated Master ESP32 sensor telemetry firmware (non-blocking Wi-Fi, safe NaN/Infinity guards, BMP280 AVG/NOMINAL fallback, CORS JSON API).
- `rx.ino` — Updated Slave ESP32 safety & L298N motorized valve firmware (relay, active-LOW buzzer, LEDs, offline buttons, safety interlocks, CORS HTTP API).
- `backend/` — Complete Python 3.11+ FastAPI + Uvicorn + HTTPX + SQLite + WebSocket (`WS /ws/live`) backend gateway and `config.json`.
- `server.ts` — Full-stack Node/Express + Vite + WebSocket (`WS /ws/live`) server used for the live preview runtime (`npm run dev`).
- `run.py` — One-command startup script launching FastAPI (port 8000) and Vite (port 5173).
- `src/` — React + Vite + Tailwind CSS + Recharts + Framer Motion frontend SPA.

## Hardware Wiring Table (Preserved Assignments)

### Master ESP32 (`tx.ino`)

| Component | GPIO | Configuration |
| :--- | :--- | :--- |
| MQ-6 Gas Sensor | GPIO 34 | Analog input (ADC1_CH6, default alert threshold 1800) |
| DHT11 | GPIO 4 | Temperature (°C) & Relative Humidity (%) |
| HX711 DT | GPIO 18 | Load cell data |
| HX711 SCK | GPIO 19 | Load cell clock |
| BMP280 | Disabled | Unavailable — uses configurable `AVG / NOMINAL` fallback (`126` default or `1013.2 hPa`) |

### Slave ESP32 (`rx.ino`)

| Component | GPIO | Behavior |
| :--- | :--- | :--- |
| Relay | GPIO 5 | `HIGH` = Tripped, `LOW` = Safe |
| Active-LOW Buzzer | GPIO 25 | `LOW` = ON, `HIGH` = OFF |
| Red LED | GPIO 13 | Tripped (latched) |
| Yellow LED | GPIO 12 | Gas alert active |
| Blue LED | GPIO 14 | Safe condition |
| Manual Trip Button | GPIO 22 | `INPUT_PULLUP` to GND (always works offline) |
| Manual Reset Button | GPIO 23 | `INPUT_PULLUP` to GND (always works offline) |
| L298N IN1 / IN2 / ENA | 26 / 27 / 33 | Motorized valve driver (`VALVE_RUN_MS = 1500` ms default) |

## Quick Start

### Option A: One-command Python FastAPI + React startup

```bash
pip install -r backend/requirements.txt
npm install
python run.py
```

- Dashboard: `http://localhost:5173`
- Backend API: `http://localhost:8000`
- Interactive OpenAPI Docs: `http://localhost:8000/docs`

### Option B: Integrated Node/Express + Vite server

```bash
npm install
npm run dev
```

Runs both API gateway, WebSocket stream, and React UI on `http://localhost:3000`.

## Operating Modes

The application starts in **DEMO / SIMULATION MODE** by default so all charts, cylinder visuals, valve animations, gas leak alerts, and safety interlocks can be tested without physical hardware.

1. Click **Simulate Gas Leak** on the Overview banner or inside Settings to trigger a simulated leak, critical red banner, buzzer siren, and valve-closing animation (strictly isolated from real hardware).
2. Switch to **Live Hardware** inside the **Settings Drawer**, enter your Master TX and Slave RX LAN IPv4 addresses, click **Test Master** / **Test Slave**, and click **Save Settings**.

## ESP32 Firmware Upload Instructions

1. Install **ESP32 by Espressif Systems** in Arduino IDE Boards Manager.
2. Install required libraries: `DHT sensor library` (Adafruit) and `HX711` (Bogde).
3. Open `tx.ino`, replace `WIFI_SSID`, `WIFI_PASSWORD`, and `SLAVE_IP`, then upload to Master ESP32. Note its printed IP from Serial Monitor (`115200` baud).
4. Open `rx.ino`, replace `WIFI_SSID` and `WIFI_PASSWORD`, then upload to Slave ESP32. Note its printed IP.
5. Configure both IPs in the dashboard Settings Drawer.

## REST & WebSocket API

- `GET /api/health` — Gateway health & uptime
- `GET /api/status` — Merged device connectivity and safety state
- `GET /api/telemetry` — Latest telemetry snapshot
- `GET /api/telemetry/history?range=1h` — Historical readings (`15m`, `1h`, `6h`, `24h`, `7d`)
- `GET /api/events` — Searchable, filterable event audit log
- `POST /api/control/trip` — Trigger emergency trip (optional `X-API-Key`)
- `POST /api/control/reset` — Reset latch (rejected with `409` if gas alert active)
- `POST /api/control/valve/open` — Command valve open (rejected with `409` if tripped/alerting)
- `POST /api/control/valve/close` — Command valve close
- `GET /api/settings` · `PUT /api/settings` — Persistent `backend/config.json`
- `POST /api/settings/test-master` · `POST /api/settings/test-slave` — Device diagnostics
- `POST /api/demo/start` · `POST /api/demo/stop` · `POST /api/demo/gas-leak` · `POST /api/demo/reset`
- `GET /api/export/csv` — Download full stored telemetry CSV
- `WS /ws/live` — Live telemetry stream

## Troubleshooting

- **Slave rejects Reset (HTTP 409):** Gas concentration is still at or above threshold. Wait for gas to clear below `gasThreshold` (or click **Clear Simulated Gas** in Demo mode).
- **Valve shows `UNCONFIRMED` / `positionConfirmed: false`:** Expected behavior — the L298N driver has no limit-switch or encoder feedback sensor, so the UI never falsely claims physical valve confirmation.
- **BMP280 shows `AVG / NOMINAL`:** Expected fallback (`126` default or `1013.2 hPa` configurable in Settings) because the BMP280 sensor is disabled.
- **Audio alarm doesn't sound automatically:** Click the speaker icon in the top bar once to unlock browser Web Audio playback.
