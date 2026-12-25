from __future__ import annotations

from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .database import init_db
from .telemetry import telemetry_service
from .websocket_manager import ws_manager
from .routes import control, export, history, settings, status


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    await telemetry_service.start()
    yield
    await telemetry_service.stop()


app = FastAPI(
    title="Cylinder Guard API",
    description="Dual-ESP32 Smart LPG Cylinder Monitoring, Leakage Detection & Motorized Valve Control Gateway",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(status.router, prefix="/api")
app.include_router(control.router, prefix="/api")
app.include_router(settings.router, prefix="/api")
app.include_router(history.router, prefix="/api")
app.include_router(export.router, prefix="/api")


@app.websocket("/ws/live")
async def websocket_live(ws: WebSocket) -> None:
    await ws_manager.connect(ws)
    try:
        if telemetry_service.latest is not None:
            await ws.send_json({"type": "telemetry", "data": telemetry_service.latest.model_dump()})
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        await ws_manager.disconnect(ws)
    except Exception:
        await ws_manager.disconnect(ws)
