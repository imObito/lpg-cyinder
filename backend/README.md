# Cylinder Guard — FastAPI Backend

Asynchronous Python gateway linking Master TX and Slave RX ESP32 boards to the React dashboard over REST and WebSockets (`WS /ws/live`), with persistent SQLite telemetry and audit logging.

## Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Interactive OpenAPI docs: `http://localhost:8000/docs`
