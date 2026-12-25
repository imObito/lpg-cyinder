#!/usr/bin/env python3
"""
CYLINDER GUARD — One-Command Startup Script
Checks Python & Node dependencies, launches the FastAPI backend (port 8000)
and Vite frontend (port 5173), and shuts down both cleanly on Ctrl+C.
"""

from __future__ import annotations

import importlib.util
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "frontend" if (ROOT / "frontend" / "package.json").exists() else ROOT


def check_python_deps() -> None:
    required = ["fastapi", "uvicorn", "httpx", "pydantic"]
    missing = [pkg for pkg in required if importlib.util.find_spec(pkg) is None]
    if missing:
        print(f"[ERROR] Missing Python packages: {', '.join(missing)}")
        print("Install them with: pip install -r backend/requirements.txt")
        sys.exit(1)


def check_node() -> str:
    npm = shutil.which("npm")
    node = shutil.which("node")
    if not npm or not node:
        print("[ERROR] Node.js and npm are required to run the React dashboard.")
        print("Install Node.js 20+ from https://nodejs.org/")
        sys.exit(1)
    return npm


def main() -> None:
    print("=" * 60)
    print("  CYLINDER GUARD — Smart LPG Safety & Monitoring System")
    print("=" * 60)

    check_python_deps()
    npm = check_node()

    if not (FRONTEND_DIR / "node_modules").exists():
        print("[SETUP] Installing frontend dependencies...")
        subprocess.run([npm, "install"], cwd=str(FRONTEND_DIR), check=True)

    env = os.environ.copy()
    env.setdefault("PYTHONUNBUFFERED", "1")

    backend_cmd = [
        sys.executable,
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        "0.0.0.0",
        "--port",
        "8000",
        "--reload",
    ]
    frontend_cmd = [npm, "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

    print("[START] Launching FastAPI backend on http://localhost:8000 ...")
    backend_proc = subprocess.Popen(backend_cmd, cwd=str(BACKEND_DIR), env=env)

    time.sleep(1.5)
    print("[START] Launching Vite React dashboard on http://localhost:5173 ...")
    frontend_proc = subprocess.Popen(frontend_cmd, cwd=str(FRONTEND_DIR), env=env)

    print()
    print("  Dashboard URL  : http://localhost:5173")
    print("  Backend API    : http://localhost:8000")
    print("  API Docs       : http://localhost:8000/docs")
    print("  Default Mode   : DEMO / SIMULATION MODE")
    print("  Press Ctrl+C to stop both services.")
    print()

    def shutdown(signum: int | None = None, frame: object | None = None) -> None:
        print("\n[STOP] Shutting down Cylinder Guard services...")
        for proc in (frontend_proc, backend_proc):
            if proc.poll() is None:
                proc.terminate()
        for proc in (frontend_proc, backend_proc):
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    try:
        while True:
            if backend_proc.poll() is not None:
                print("[WARN] Backend process exited unexpectedly.")
                shutdown()
            if frontend_proc.poll() is not None:
                print("[WARN] Frontend process exited unexpectedly.")
                shutdown()
            time.sleep(1.0)
    except KeyboardInterrupt:
        shutdown()


if __name__ == "__main__":
    main()
