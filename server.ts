import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type EventRecord,
  type EventSource,
  type OperatingMode,
  type Severity,
  type TelemetryPoint,
  type TelemetrySnapshot,
  type ValveState,
} from './src/types/telemetry.ts';
import { safeNumber } from './src/utils/calculations.ts';
import { canOpenValve, canPerformReset, sanitizeCsvCell, validateLanIpv4 } from './src/utils/safety.ts';

const ROOT_DIR = path.resolve(process.cwd());
const CONFIG_PATH = path.resolve(ROOT_DIR, 'backend', 'config.json');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const TELEMETRY_PATH = path.resolve(DATA_DIR, 'telemetry.json');
const EVENTS_PATH = path.resolve(DATA_DIR, 'events.json');
const MAX_STORED_TELEMETRY = 2500;
const MAX_STORED_EVENTS = 1000;
const PORT = Number(process.env.PORT || 3000);

const FIRMWARE_FILES: Record<string, { file: string; downloadName: string }> = {
  tx: { file: path.resolve(ROOT_DIR, 'tx.ino'), downloadName: 'tx.ino' },
  rx: { file: path.resolve(ROOT_DIR, 'rx.ino'), downloadName: 'rx.ino' },
};

// ==================== PERSISTENCE HELPERS ====================
function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

function validateSettings(raw: Partial<AppSettings>): { valid: boolean; value?: AppSettings; error?: string } {
  const mode: OperatingMode = raw.mode === 'hardware' ? 'hardware' : 'demo';
  const masterIpCheck = validateLanIpv4(String(raw.masterIp ?? DEFAULT_SETTINGS.masterIp));
  if (!masterIpCheck.valid) return { valid: false, error: `Master IP: ${masterIpCheck.error}` };
  const slaveIpCheck = validateLanIpv4(String(raw.slaveIp ?? DEFAULT_SETTINGS.slaveIp));
  if (!slaveIpCheck.valid) return { valid: false, error: `Slave IP: ${slaveIpCheck.error}` };

  const clampInt = (v: unknown, def: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(safeNumber(v, def))));
  const clampFloat = (v: unknown, def: number, min: number, max: number) =>
    Math.min(max, Math.max(min, safeNumber(v, def)));

  const fullW = clampFloat(raw.fullCylinderWeightG, DEFAULT_SETTINGS.fullCylinderWeightG, 1000, 100000);
  const emptyW = clampFloat(raw.emptyCylinderWeightG, DEFAULT_SETTINGS.emptyCylinderWeightG, 0, 90000);
  if (fullW <= emptyW) {
    return { valid: false, error: 'Full cylinder weight must be greater than empty cylinder weight.' };
  }

  const gasThreshold = clampInt(raw.gasThreshold, DEFAULT_SETTINGS.gasThreshold, 100, 4095);
  const gasWarningThreshold = clampInt(
    raw.gasWarningThreshold,
    Math.min(DEFAULT_SETTINGS.gasWarningThreshold, gasThreshold - 100),
    50,
    gasThreshold - 10
  );

  const unit = raw.pressureUnit === 'kPa' || raw.pressureUnit === 'psi' ? raw.pressureUnit : 'hPa';
  const policy = raw.alarmPolicy === 'auto' ? 'auto' : 'latch';

  return {
    valid: true,
    value: {
      mode,
      masterIp: masterIpCheck.normalized,
      masterPort: clampInt(raw.masterPort, DEFAULT_SETTINGS.masterPort, 1, 65535),
      slaveIp: slaveIpCheck.normalized,
      slavePort: clampInt(raw.slavePort, DEFAULT_SETTINGS.slavePort, 1, 65535),
      pollIntervalMs: clampInt(raw.pollIntervalMs, DEFAULT_SETTINGS.pollIntervalMs, 500, 30000),
      connectionTimeoutMs: clampInt(raw.connectionTimeoutMs, DEFAULT_SETTINGS.connectionTimeoutMs, 500, 10000),
      gasThreshold,
      gasWarningThreshold,
      fullCylinderWeightG: fullW,
      emptyCylinderWeightG: emptyW,
      pressureDisplayValue: clampFloat(raw.pressureDisplayValue, DEFAULT_SETTINGS.pressureDisplayValue, 0, 2000),
      pressureUnit: unit,
      pressureJitter: Boolean(raw.pressureJitter),
      loadCellCalibrationFactor: clampFloat(raw.loadCellCalibrationFactor, DEFAULT_SETTINGS.loadCellCalibrationFactor, 1, 100000),
      valveRunMs: clampInt(raw.valveRunMs, DEFAULT_SETTINGS.valveRunMs, 500, 10000),
      valveMoveTimeoutMs: clampInt(raw.valveMoveTimeoutMs, DEFAULT_SETTINGS.valveMoveTimeoutMs, 1000, 15000),
      alarmPolicy: policy,
      controlApiKey: typeof raw.controlApiKey === 'string' ? raw.controlApiKey.trim().slice(0, 128) : '',
    },
  };
}

function loadSettings(): AppSettings {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      const res = validateSettings(parsed);
      if (res.valid && res.value) return res.value;
    }
  } catch {
    // Fallback to defaults if file is malformed
  }
  writeJsonAtomic(CONFIG_PATH, DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS };
}

function seedDemoHistory(settings: AppSettings): TelemetryPoint[] {
  const now = Date.now();
  const points: TelemetryPoint[] = [];
  const total = 60;
  let weight = 25000;
  for (let i = 0; i < total; i++) {
    const t = new Date(now - (total - i) * 60_000);
    weight = Math.max(settings.emptyCylinderWeightG, weight - (0.35 + Math.sin(i * 0.4) * 0.08));
    const wave = Math.sin(i * 0.25) * 45 + Math.cos(i * 0.7) * 20;
    const gas = Math.round(Math.max(240, Math.min(680, 410 + wave)));
    const temp = Number((27.2 + Math.sin(i * 0.15) * 1.4).toFixed(1));
    const hum = Number((54.0 + Math.cos(i * 0.18) * 3.5).toFixed(1));
    const pressure = settings.pressureJitter
      ? Number((settings.pressureDisplayValue + Math.sin(i) * 0.15).toFixed(1))
      : settings.pressureDisplayValue;
    points.push({
      id: i + 1,
      timestamp: t.toISOString(),
      mode: 'demo',
      temp,
      hum,
      pressure,
      pressureSource: 'AVG_NOMINAL',
      weight: Number(weight.toFixed(1)),
      gas,
      alert: false,
      tripped: false,
      gasAlert: false,
      valve: 'OPEN',
      masterOnline: true,
      slaveOnline: true,
    });
  }
  return points;
}

function seedDemoEvents(): EventRecord[] {
  const now = Date.now();
  return [
    {
      id: 1,
      timestamp: new Date(now - 55 * 60_000).toISOString(),
      category: 'Configuration updated',
      severity: 'info',
      source: 'System',
      device: 'Gateway',
      description: 'Initialized Cylinder Guard in DEMO / SIMULATION mode (BMP280 unavailable — AVG/NOMINAL fallback active).',
      mode: 'demo',
    },
    {
      id: 2,
      timestamp: new Date(now - 42 * 60_000).toISOString(),
      category: 'Device reconnected',
      severity: 'info',
      source: 'System',
      device: 'Master TX',
      description: 'Simulated Master TX telemetry link established on channel 80.',
      mode: 'demo',
    },
    {
      id: 3,
      timestamp: new Date(now - 41 * 60_000).toISOString(),
      category: 'Valve opened',
      severity: 'info',
      source: 'System',
      device: 'Slave RX',
      description: 'Commanded valve open sequence completed (no limit-switch position feedback sensor).',
      mode: 'demo',
    },
  ];
}

function loadTelemetry(settings: AppSettings): TelemetryPoint[] {
  try {
    if (fs.existsSync(TELEMETRY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(TELEMETRY_PATH, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Re-seed below
  }
  const seeded = seedDemoHistory(settings);
  writeJsonAtomic(TELEMETRY_PATH, seeded);
  return seeded;
}

function loadEvents(): EventRecord[] {
  try {
    if (fs.existsSync(EVENTS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(EVENTS_PATH, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Re-seed below
  }
  const seeded = seedDemoEvents();
  writeJsonAtomic(EVENTS_PATH, seeded);
  return seeded;
}

// ==================== GLOBAL STATE ====================
const STARTED_AT = Date.now();
let settings: AppSettings = loadSettings();
let telemetryHistory: TelemetryPoint[] = loadTelemetry(settings);
let events: EventRecord[] = loadEvents();
let nextTelemetryId = telemetryHistory.reduce((m, p) => Math.max(m, p.id), 0) + 1;
let nextEventId = events.reduce((m, e) => Math.max(m, e.id), 0) + 1;

// Demo simulation state (strictly isolated from hardware)
const sim = {
  temp: 27.6,
  hum: 54.0,
  weight: telemetryHistory.length > 0 ? telemetryHistory[telemetryHistory.length - 1].weight : 24980,
  gas: 412,
  leakActive: false,
  tripped: false,
  gasAlert: false,
  valve: 'OPEN' as ValveState,
  motorTarget: 'OPEN' as ValveState,
  motorUntilMs: 0,
  lastValveAction: 'Opened at startup (simulated)',
};

// Transition trackers to avoid duplicate events
let lastGasAlert = false;
let lastTripped = false;
let lastValve: ValveState = 'OPEN';
let lastMasterOnline: boolean | null = null;
let lastSlaveOnline: boolean | null = null;
let masterLastSeen: string | null = null;
let slaveLastSeen: string | null = null;
let hardwareLastValveAction = 'Booted (no position sensor)';
let latestSnapshot: TelemetrySnapshot | null = null;
let saveCounter = 0;

function appendEvent(
  category: string,
  description: string,
  severity: Severity,
  source: EventSource,
  device: string,
  mode: OperatingMode
): EventRecord {
  const record: EventRecord = {
    id: nextEventId++,
    timestamp: new Date().toISOString(),
    category,
    severity,
    source,
    device,
    description,
    mode,
  };
  events.unshift(record);
  if (events.length > MAX_STORED_EVENTS) {
    events = events.slice(0, MAX_STORED_EVENTS);
  }
  writeJsonAtomic(EVENTS_PATH, events);
  broadcast({ type: 'event', data: record });
  return record;
}

function appendTelemetry(snap: TelemetrySnapshot): void {
  const pt: TelemetryPoint = {
    id: nextTelemetryId++,
    timestamp: snap.timestamp,
    mode: snap.mode,
    temp: snap.temp,
    hum: snap.hum,
    pressure: snap.pressure,
    pressureSource: 'AVG_NOMINAL',
    weight: snap.weight,
    gas: snap.gas,
    alert: snap.alert,
    tripped: snap.tripped,
    gasAlert: snap.gasAlert,
    valve: snap.valve,
    masterOnline: snap.master.online,
    slaveOnline: snap.slave.online,
  };
  telemetryHistory.push(pt);
  if (telemetryHistory.length > MAX_STORED_TELEMETRY) {
    telemetryHistory = telemetryHistory.slice(telemetryHistory.length - MAX_STORED_TELEMETRY);
  }
  saveCounter++;
  if (saveCounter % 5 === 0) {
    writeJsonAtomic(TELEMETRY_PATH, telemetryHistory);
  }
}

function startSimValveMove(target: ValveState, reason: string, durationMs: number): void {
  sim.valve = 'MOVING';
  sim.motorTarget = target;
  sim.motorUntilMs = Date.now() + durationMs;
  sim.lastValveAction = reason;
}

function stepDemo(): TelemetrySnapshot {
  const now = Date.now();
  if (sim.valve === 'MOVING' && now >= sim.motorUntilMs) {
    sim.valve = sim.motorTarget;
  }

  sim.temp = Number(Math.max(19, Math.min(40, sim.temp + (Math.random() - 0.5) * 0.25)).toFixed(1));
  sim.hum = Number(Math.max(32, Math.min(82, sim.hum + (Math.random() - 0.5) * 0.6)).toFixed(1));

  if (!sim.tripped && sim.valve === 'OPEN') {
    sim.weight = Number(Math.max(settings.emptyCylinderWeightG, sim.weight - Math.random() * 0.6).toFixed(1));
  }

  if (sim.leakActive) {
    const target = Math.max(settings.gasThreshold + 480, 2280);
    sim.gas = Math.round(
      Math.max(settings.gasThreshold + 120, Math.min(3950, sim.gas + (target - sim.gas) * 0.25 + (Math.random() - 0.4) * 55))
    );
  } else {
    sim.gas = Math.round(
      Math.max(220, Math.min(720, sim.gas + (415 - sim.gas) * 0.1 + (Math.random() - 0.5) * 38))
    );
  }

  sim.gasAlert = sim.gas >= settings.gasThreshold;
  if (sim.gasAlert && !sim.tripped) {
    sim.tripped = true;
    startSimValveMove('CLOSED', 'Auto-closed on gas threshold breach (simulated)', settings.valveRunMs);
  }

  const pressure = settings.pressureJitter
    ? Number((settings.pressureDisplayValue + (Math.random() * 0.4 - 0.2)).toFixed(1))
    : Number(settings.pressureDisplayValue.toFixed(1));

  const ts = new Date(now).toISOString();
  return {
    timestamp: ts,
    mode: 'demo',
    temp: sim.temp,
    hum: sim.hum,
    pressure,
    pressureSource: 'AVG_NOMINAL',
    weight: sim.weight,
    gas: sim.gas,
    gasThreshold: settings.gasThreshold,
    alert: sim.gasAlert || sim.tripped,
    tripped: sim.tripped,
    gasAlert: sim.gasAlert,
    valve: sim.valve,
    positionConfirmed: false,
    motorRunning: sim.valve === 'MOVING',
    lastValveAction: sim.lastValveAction,
    valveRunMs: settings.valveRunMs,
    dhtOk: true,
    hx711Ok: true,
    bmp280Status: 'unavailable',
    master: {
      online: true,
      ip: settings.masterIp,
      port: settings.masterPort,
      lastSeen: ts,
      lastError: null,
      latencyMs: 14 + Math.floor(Math.random() * 14),
    },
    slave: {
      online: true,
      ip: settings.slaveIp,
      port: settings.slavePort,
      lastSeen: ts,
      lastError: null,
      latencyMs: 11 + Math.floor(Math.random() * 12),
    },
  };
}

// ==================== HARDWARE HTTP CLIENT (SSRF-GUARDED) ====================
async function fetchDevice(
  ip: string,
  port: number,
  fixedPath: '/status' | '/trip' | '/reset' | '/valve/open' | '/valve/close' | '/config',
  method: 'GET' | 'POST',
  timeoutMs: number,
  body?: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; latencyMs: number; error: string | null }> {
  const ipCheck = validateLanIpv4(ip);
  if (!ipCheck.valid) {
    return { ok: false, status: 0, data: null, latencyMs: 0, error: ipCheck.error || 'Invalid IPv4' };
  }
  const safePort = Math.min(65535, Math.max(1, Math.round(port)));
  const url = new URL(`http://${ipCheck.normalized}:${safePort}${fixedPath}`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const resp = await fetch(url.toString(), {
      method,
      signal: controller.signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const latencyMs = Date.now() - t0;
    let data: Record<string, unknown> | null = null;
    try {
      data = (await resp.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }
    return {
      ok: resp.ok,
      status: resp.status,
      data,
      latencyMs,
      error: resp.ok ? null : `HTTP ${resp.status}`,
    };
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const message = err instanceof Error ? (err.name === 'AbortError' ? 'Request timed out' : err.message) : 'Unreachable';
    return { ok: false, status: 0, data: null, latencyMs, error: message.slice(0, 120) };
  } finally {
    clearTimeout(timer);
  }
}

function detectTransitions(snap: TelemetrySnapshot): void {
  const src: EventSource = snap.mode === 'demo' ? 'System' : 'Hardware';

  if (snap.gasAlert && !lastGasAlert) {
    appendEvent(
      'Gas leak detected',
      `MQ-6 gas reading reached ${snap.gas} ADC (threshold ${snap.gasThreshold} ADC).`,
      'critical',
      src,
      'Master TX',
      snap.mode
    );
  } else if (!snap.gasAlert && lastGasAlert) {
    appendEvent(
      'Gas level returned to safe',
      `MQ-6 gas reading dropped to ${snap.gas} ADC below threshold.`,
      'info',
      src,
      'Master TX',
      snap.mode
    );
  }

  if (snap.tripped && !lastTripped && snap.gasAlert) {
    appendEvent(
      'Automatic trip',
      'Safety relay latched and valve closing commanded due to gas alert.',
      'critical',
      src,
      'Slave RX',
      snap.mode
    );
  }

  if (snap.valve !== lastValve) {
    if (snap.valve === 'CLOSED') {
      appendEvent('Valve closed', 'Commanded valve close completed (no position feedback sensor).', 'warning', src, 'Slave RX', snap.mode);
    } else if (snap.valve === 'OPEN') {
      appendEvent('Valve opened', 'Commanded valve open completed (no position feedback sensor).', 'info', src, 'Slave RX', snap.mode);
    } else if (snap.valve === 'MOVING') {
      appendEvent('Valve movement', `L298N actuator energized (${snap.valveRunMs} ms duration).`, 'info', src, 'Slave RX', snap.mode);
    }
  }

  if (snap.mode === 'hardware') {
    if (lastMasterOnline === true && !snap.master.online) {
      appendEvent('Master disconnected', `Lost connection to Master TX at ${snap.master.ip}:${snap.master.port}.`, 'warning', 'System', 'Master TX', snap.mode);
    } else if (lastMasterOnline === false && snap.master.online) {
      appendEvent('Device reconnected', `Master TX reconnected at ${snap.master.ip}:${snap.master.port}.`, 'info', 'System', 'Master TX', snap.mode);
    }
    if (lastSlaveOnline === true && !snap.slave.online) {
      appendEvent('Slave disconnected', `Lost connection to Slave RX at ${snap.slave.ip}:${snap.slave.port}.`, 'warning', 'System', 'Slave RX', snap.mode);
    } else if (lastSlaveOnline === false && snap.slave.online) {
      appendEvent('Device reconnected', `Slave RX reconnected at ${snap.slave.ip}:${snap.slave.port}.`, 'info', 'System', 'Slave RX', snap.mode);
    }
  }

  lastGasAlert = snap.gasAlert;
  lastTripped = snap.tripped;
  lastValve = snap.valve;
  lastMasterOnline = snap.master.online;
  lastSlaveOnline = snap.slave.online;
}

async function pollOnce(): Promise<TelemetrySnapshot> {
  let snap: TelemetrySnapshot;
  if (settings.mode === 'demo') {
    snap = stepDemo();
  } else {
    const [masterRes, slaveRes] = await Promise.all([
      fetchDevice(settings.masterIp, settings.masterPort, '/status', 'GET', settings.connectionTimeoutMs),
      fetchDevice(settings.slaveIp, settings.slavePort, '/status', 'GET', settings.connectionTimeoutMs),
    ]);
    const ts = new Date().toISOString();
    if (masterRes.ok) masterLastSeen = ts;
    if (slaveRes.ok) slaveLastSeen = ts;

    const m = masterRes.data ?? {};
    const s = slaveRes.data ?? {};
    const sensors = (m.sensors as Record<string, unknown> | undefined) ?? {};
    const valveRaw = String(s.valve ?? 'UNKNOWN').toUpperCase();
    const valve: ValveState =
      valveRaw === 'OPEN' || valveRaw === 'CLOSED' || valveRaw === 'MOVING' ? valveRaw : 'UNKNOWN';

    const gas = Math.round(safeNumber(m.gas, 0));
    const tripped = Boolean(s.tripped);
    const gasAlert = Boolean(m.alert || s.gasAlert || (masterRes.ok && gas >= settings.gasThreshold));
    const pressureVal = settings.pressureJitter
      ? safeNumber(m.pressure, settings.pressureDisplayValue)
      : settings.pressureDisplayValue;

    snap = {
      timestamp: ts,
      mode: 'hardware',
      temp: Number(safeNumber(m.temp, 0).toFixed(1)),
      hum: Number(safeNumber(m.hum, 0).toFixed(1)),
      pressure: Number(pressureVal.toFixed(1)),
      pressureSource: 'AVG_NOMINAL',
      weight: Number(safeNumber(m.weight, 0).toFixed(1)),
      gas,
      gasThreshold: settings.gasThreshold,
      alert: tripped || gasAlert,
      tripped,
      gasAlert,
      valve,
      positionConfirmed: false,
      motorRunning: Boolean(s.motorRunning),
      lastValveAction: hardwareLastValveAction,
      valveRunMs: settings.valveRunMs,
      dhtOk: Boolean(sensors.dhtOk ?? masterRes.ok),
      hx711Ok: Boolean(sensors.hx711Ok ?? masterRes.ok),
      bmp280Status: 'unavailable',
      master: {
        online: masterRes.ok,
        ip: settings.masterIp,
        port: settings.masterPort,
        lastSeen: masterLastSeen,
        lastError: masterRes.error,
        latencyMs: masterRes.ok ? masterRes.latencyMs : null,
      },
      slave: {
        online: slaveRes.ok,
        ip: settings.slaveIp,
        port: settings.slavePort,
        lastSeen: slaveLastSeen,
        lastError: slaveRes.error,
        latencyMs: slaveRes.ok ? slaveRes.latencyMs : null,
      },
    };
  }

  latestSnapshot = snap;
  detectTransitions(snap);
  appendTelemetry(snap);
  broadcast({ type: 'telemetry', data: snap });
  return snap;
}

// ==================== WEBSOCKET BROADCASTER ====================
const wsClients = new Set<WebSocket>();
function broadcast(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

// ==================== AUTH MIDDLEWARE FOR OPTIONAL API KEY ====================
function verifyControlKey(req: Request, res: Response, next: NextFunction): void {
  const expected = settings.controlApiKey.trim();
  if (!expected) {
    next();
    return;
  }
  const provided = String(req.header('x-api-key') || '').trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ ok: false, message: 'Invalid or missing X-API-Key header for control commands.' });
    return;
  }
  next();
}

// ==================== SERVER SETUP ====================
async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Basic health & status
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
      mode: settings.mode,
      websocketClients: wsClients.size,
      storedTelemetry: telemetryHistory.length,
      storedEvents: events.length,
    });
  });

  app.get('/api/status', async (_req, res) => {
    const snap = latestSnapshot ?? (await pollOnce());
    res.json({
      mode: snap.mode,
      master: snap.master,
      slave: snap.slave,
      alert: snap.alert,
      tripped: snap.tripped,
      gasAlert: snap.gasAlert,
      valve: snap.valve,
      positionConfirmed: snap.positionConfirmed,
      timestamp: snap.timestamp,
    });
  });

  app.get('/api/telemetry', async (_req, res) => {
    const snap = latestSnapshot ?? (await pollOnce());
    res.json(snap);
  });

  app.get('/api/telemetry/history', (req, res) => {
    const rangeParam = String(req.query.range || '1h');
    const rangeMinutesMap: Record<string, number> = {
      '15m': 15,
      '1h': 60,
      '6h': 360,
      '24h': 1440,
      '7d': 10080,
    };
    const minutes = rangeMinutesMap[rangeParam] ?? 60;
    const cutoff = Date.now() - minutes * 60_000;
    const limit = Math.min(2000, Math.max(1, Number(req.query.limit || 120)));
    const modeFilter = req.query.mode === 'demo' || req.query.mode === 'hardware' ? req.query.mode : null;

    const filtered = telemetryHistory.filter((p) => {
      const ts = Date.parse(p.timestamp);
      if (Number.isNaN(ts) || ts < cutoff) return false;
      if (modeFilter && p.mode !== modeFilter) return false;
      return true;
    });

    const items = filtered.slice(-limit);
    res.json({
      items,
      count: items.length,
      totalStored: telemetryHistory.length,
      range: rangeParam,
    });
  });

  app.get('/api/events', (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const category = String(req.query.category || 'all');
    const severity = String(req.query.severity || 'all');
    const mode = String(req.query.mode || 'all');
    const dateFrom = req.query.from ? Date.parse(String(req.query.from)) : NaN;
    const dateTo = req.query.to ? Date.parse(String(req.query.to)) + 86_399_999 : NaN;
    const limit = Math.min(500, Math.max(1, Number(req.query.limit || 50)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    const filtered = events.filter((e) => {
      if (search && !`${e.category} ${e.description} ${e.device} ${e.source}`.toLowerCase().includes(search)) {
        return false;
      }
      if (category !== 'all' && e.category !== category) return false;
      if (severity !== 'all' && e.severity !== severity) return false;
      if (mode !== 'all' && e.mode !== mode) return false;
      const ts = Date.parse(e.timestamp);
      if (Number.isFinite(dateFrom) && ts < dateFrom) return false;
      if (Number.isFinite(dateTo) && ts > dateTo) return false;
      return true;
    });

    res.json({
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
      limit,
      offset,
    });
  });

  // Control commands
  app.post('/api/control/trip', verifyControlKey, async (_req, res) => {
    if (settings.mode === 'demo') {
      sim.tripped = true;
      startSimValveMove('CLOSED', 'Emergency trip closed valve (simulated)', settings.valveRunMs);
      const snap = await pollOnce();
      appendEvent('Manual trip', 'Emergency trip latched and valve closing commanded (demo mode).', 'critical', 'Dashboard', 'Slave RX', 'demo');
      res.json({ ok: true, message: 'Emergency trip latched (demo mode). Valve closing commanded.', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
      return;
    }
    const result = await fetchDevice(settings.slaveIp, settings.slavePort, '/trip', 'POST', settings.connectionTimeoutMs);
    if (!result.ok) {
      res.status(502).json({ ok: false, message: `Slave trip command failed: ${result.error || 'Unreachable'}` });
      return;
    }
    hardwareLastValveAction = 'Emergency trip closed valve';
    const snap = await pollOnce();
    appendEvent('Manual trip', 'Emergency trip confirmed by Slave RX.', 'critical', 'Dashboard', 'Slave RX', 'hardware');
    res.json({ ok: true, message: 'Emergency trip confirmed by Slave RX.', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
  });

  app.post('/api/control/reset', verifyControlKey, async (_req, res) => {
    if (settings.mode === 'demo') {
      const check = canPerformReset(sim.gasAlert || sim.leakActive, sim.gas, settings.gasThreshold);
      if (!check.allowed) {
        appendEvent('Software reset', `REJECTED: ${check.reason}`, 'warning', 'Dashboard', 'Slave RX', 'demo');
        res.status(409).json({ ok: false, message: check.reason, tripped: sim.tripped, gasAlert: sim.gasAlert, valve: sim.valve, positionConfirmed: false });
        return;
      }
      sim.tripped = false;
      startSimValveMove('OPEN', 'System reset opened valve (simulated)', settings.valveRunMs);
      const snap = await pollOnce();
      appendEvent('Software reset', 'System reset confirmed (demo mode). Valve opening commanded.', 'info', 'Dashboard', 'Slave RX', 'demo');
      res.json({ ok: true, message: 'System reset confirmed (demo mode). Valve opening commanded.', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
      return;
    }

    if (latestSnapshot) {
      const check = canPerformReset(latestSnapshot.gasAlert, latestSnapshot.gas, settings.gasThreshold);
      if (!check.allowed) {
        res.status(409).json({ ok: false, message: check.reason });
        return;
      }
    }

    const result = await fetchDevice(settings.slaveIp, settings.slavePort, '/reset', 'POST', settings.connectionTimeoutMs);
    if (result.status === 409) {
      res.status(409).json({ ok: false, message: String(result.data?.message || 'Reset rejected by Slave RX safety interlock.') });
      return;
    }
    if (!result.ok) {
      res.status(502).json({ ok: false, message: `Slave reset failed: ${result.error || 'Unreachable'}` });
      return;
    }
    hardwareLastValveAction = 'System reset opened valve';
    const snap = await pollOnce();
    appendEvent('Software reset', 'System reset confirmed by Slave RX.', 'info', 'Dashboard', 'Slave RX', 'hardware');
    res.json({ ok: true, message: 'System reset confirmed by Slave RX.', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
  });

  app.post('/api/control/valve/open', verifyControlKey, async (_req, res) => {
    if (settings.mode === 'demo') {
      const check = canOpenValve(sim.tripped, sim.gasAlert || sim.leakActive, sim.valve);
      if (!check.allowed) {
        res.status(409).json({ ok: false, message: check.reason, tripped: sim.tripped, gasAlert: sim.gasAlert, valve: sim.valve, positionConfirmed: false });
        return;
      }
      startSimValveMove('OPEN', 'Manual open command (simulated)', settings.valveRunMs);
      const snap = await pollOnce();
      res.json({ ok: true, message: 'Valve opening commanded (demo mode — no position sensor).', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
      return;
    }

    const result = await fetchDevice(settings.slaveIp, settings.slavePort, '/valve/open', 'POST', settings.connectionTimeoutMs);
    if (result.status === 409) {
      res.status(409).json({ ok: false, message: String(result.data?.message || 'Valve open rejected by Slave RX safety interlock.') });
      return;
    }
    if (!result.ok) {
      res.status(502).json({ ok: false, message: `Valve open failed: ${result.error || 'Unreachable'}` });
      return;
    }
    hardwareLastValveAction = 'Manual valve open commanded';
    const snap = await pollOnce();
    res.json({ ok: true, message: 'Valve open commanded (no position feedback sensor).', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
  });

  app.post('/api/control/valve/close', verifyControlKey, async (_req, res) => {
    if (settings.mode === 'demo') {
      startSimValveMove('CLOSED', 'Manual close command (simulated)', settings.valveRunMs);
      const snap = await pollOnce();
      res.json({ ok: true, message: 'Valve closing commanded (demo mode — no position sensor).', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
      return;
    }

    const result = await fetchDevice(settings.slaveIp, settings.slavePort, '/valve/close', 'POST', settings.connectionTimeoutMs);
    if (!result.ok) {
      res.status(502).json({ ok: false, message: `Valve close failed: ${result.error || 'Unreachable'}` });
      return;
    }
    hardwareLastValveAction = 'Manual valve close commanded';
    const snap = await pollOnce();
    res.json({ ok: true, message: 'Valve close commanded (no position feedback sensor).', tripped: snap.tripped, gasAlert: snap.gasAlert, valve: snap.valve, positionConfirmed: false });
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    res.json({ ...settings, controlApiKey: settings.controlApiKey ? '••••••••' : '' });
  });

  app.put('/api/settings', async (req, res) => {
    const incoming = req.body ?? {};
    const merged = {
      ...settings,
      ...incoming,
      // Preserve existing API key if masked placeholder was sent back
      controlApiKey:
        incoming.controlApiKey === '••••••••'
          ? settings.controlApiKey
          : incoming.controlApiKey ?? settings.controlApiKey,
    };
    const check = validateSettings(merged);
    if (!check.valid || !check.value) {
      res.status(400).json({ ok: false, message: check.error || 'Invalid settings payload.' });
      return;
    }
    const prevMode = settings.mode;
    settings = check.value;
    writeJsonAtomic(CONFIG_PATH, settings);

    if (prevMode !== settings.mode) {
      lastMasterOnline = null;
      lastSlaveOnline = null;
      appendEvent('Configuration updated', `Switched operating mode from ${prevMode.toUpperCase()} to ${settings.mode.toUpperCase()}.`, 'info', 'Dashboard', 'Gateway', settings.mode);
    } else {
      appendEvent('Configuration updated', `Updated configuration (Gas threshold ${settings.gasThreshold} ADC, Valve run ${settings.valveRunMs} ms).`, 'info', 'Dashboard', 'Gateway', settings.mode);
    }

    restartPollingLoop();
    await pollOnce();

    if (settings.mode === 'hardware') {
      void fetchDevice(settings.masterIp, settings.masterPort, '/config', 'POST', settings.connectionTimeoutMs, {
        threshold: settings.gasThreshold,
        calibrationFactor: settings.loadCellCalibrationFactor,
        avgPressure: settings.pressureDisplayValue,
        pressureJitter: settings.pressureJitter,
      });
      void fetchDevice(settings.slaveIp, settings.slavePort, '/config', 'POST', settings.connectionTimeoutMs, {
        valveRunMs: settings.valveRunMs,
      });
    }

    res.json({ ...settings, controlApiKey: settings.controlApiKey ? '••••••••' : '' });
  });

  app.post('/api/settings/test-master', async (_req, res) => {
    if (settings.mode === 'demo') {
      res.json({
        ok: true,
        device: 'Master TX (Demo)',
        ip: settings.masterIp,
        port: settings.masterPort,
        latencyMs: 18,
        message: 'Simulated Master TX link healthy. Switch to Live Hardware mode to test physical ESP32.',
      });
      return;
    }
    const result = await fetchDevice(settings.masterIp, settings.masterPort, '/status', 'GET', settings.connectionTimeoutMs);
    res.json({
      ok: result.ok,
      device: 'Master TX',
      ip: settings.masterIp,
      port: settings.masterPort,
      latencyMs: result.ok ? result.latencyMs : null,
      message: result.ok ? 'Master TX responded with valid telemetry JSON.' : `Connection failed: ${result.error}`,
    });
  });

  app.post('/api/settings/test-slave', async (_req, res) => {
    if (settings.mode === 'demo') {
      res.json({
        ok: true,
        device: 'Slave RX (Demo)',
        ip: settings.slaveIp,
        port: settings.slavePort,
        latencyMs: 15,
        message: 'Simulated Slave RX link healthy. Switch to Live Hardware mode to test physical ESP32.',
      });
      return;
    }
    const result = await fetchDevice(settings.slaveIp, settings.slavePort, '/status', 'GET', settings.connectionTimeoutMs);
    res.json({
      ok: result.ok,
      device: 'Slave RX',
      ip: settings.slaveIp,
      port: settings.slavePort,
      latencyMs: result.ok ? result.latencyMs : null,
      message: result.ok ? 'Slave RX responded with valid safety status JSON.' : `Connection failed: ${result.error}`,
    });
  });

  // Demo endpoints (strictly isolated from live hardware)
  app.post('/api/demo/start', async (_req, res) => {
    settings = { ...settings, mode: 'demo' };
    writeJsonAtomic(CONFIG_PATH, settings);
    appendEvent('Configuration updated', 'Switched to DEMO / SIMULATION mode.', 'info', 'Dashboard', 'Gateway', 'demo');
    restartPollingLoop();
    const snap = await pollOnce();
    res.json({ ok: true, mode: 'demo', telemetry: snap });
  });

  app.post('/api/demo/stop', async (_req, res) => {
    sim.leakActive = false;
    sim.gasAlert = false;
    settings = { ...settings, mode: 'hardware' };
    writeJsonAtomic(CONFIG_PATH, settings);
    lastMasterOnline = null;
    lastSlaveOnline = null;
    appendEvent('Configuration updated', 'Switched to LIVE HARDWARE mode.', 'info', 'Dashboard', 'Gateway', 'hardware');
    restartPollingLoop();
    const snap = await pollOnce();
    res.json({ ok: true, mode: 'hardware', telemetry: snap });
  });

  app.post('/api/demo/gas-leak', async (_req, res) => {
    if (settings.mode !== 'demo') {
      res.status(400).json({ ok: false, message: 'Gas leak simulation is disabled in Live Hardware mode to protect physical equipment.' });
      return;
    }
    sim.leakActive = true;
    sim.gas = Math.max(settings.gasThreshold + 440, 2240);
    sim.gasAlert = true;
    sim.tripped = true;
    startSimValveMove('CLOSED', 'Auto-closed on simulated gas leak', settings.valveRunMs);
    const snap = await pollOnce();
    res.json({ ok: true, message: 'Simulated critical gas leak triggered (isolated from real hardware).', telemetry: snap });
  });

  app.post('/api/demo/clear-leak', async (_req, res) => {
    if (settings.mode !== 'demo') {
      res.status(400).json({ ok: false, message: 'Only available in Demo mode.' });
      return;
    }
    sim.leakActive = false;
    sim.gas = 408;
    sim.gasAlert = false;
    const snap = await pollOnce();
    res.json({ ok: true, message: 'Simulated gas cloud cleared. You may now perform System Reset to clear trip latch.', telemetry: snap });
  });

  app.post('/api/demo/reset', async (_req, res) => {
    if (settings.mode !== 'demo') {
      res.status(400).json({ ok: false, message: 'Demo reset is only allowed in Demo mode.' });
      return;
    }
    sim.leakActive = false;
    sim.gas = 405;
    sim.gasAlert = false;
    sim.tripped = false;
    sim.temp = 27.6;
    sim.hum = 54.0;
    sim.weight = 24980;
    sim.valve = 'OPEN';
    sim.motorTarget = 'OPEN';
    sim.lastValveAction = 'Demo state reset to safe nominal values';
    const snap = await pollOnce();
    appendEvent('Software reset', 'Demo state restored to nominal operating conditions.', 'info', 'Dashboard', 'Gateway', 'demo');
    res.json({ ok: true, message: 'Demo state reset to safe nominal values.', telemetry: snap });
  });

  // CSV export of full stored telemetry
  app.get('/api/export/csv', (_req, res) => {
    const header = [
      'timestamp',
      'mode',
      'temp_c',
      'humidity_pct',
      'pressure',
      'pressure_source',
      'weight_g',
      'gas_adc',
      'alert',
      'tripped',
      'gas_alert',
      'valve',
      'master_online',
      'slave_online',
    ].join(',');
    const rows = telemetryHistory.map((p) =>
      [
        p.timestamp,
        p.mode,
        p.temp,
        p.hum,
        p.pressure,
        p.pressureSource,
        p.weight,
        p.gas,
        p.alert ? 1 : 0,
        p.tripped ? 1 : 0,
        p.gasAlert ? 1 : 0,
        p.valve,
        p.masterOnline ? 1 : 0,
        p.slaveOnline ? 1 : 0,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    const csv = `${header}\n${rows.join('\n')}\n`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cylinder-guard-telemetry.csv"');
    res.send(csv);
  });

  // Firmware file access (strict allowlist)
  app.get('/api/firmware/:target', (req, res) => {
    const key = String(req.params.target || '').toLowerCase();
    const entry = FIRMWARE_FILES[key];
    if (!entry || !fs.existsSync(entry.file)) {
      res.status(404).json({ ok: false, message: 'Firmware file not found.' });
      return;
    }
    const content = fs.readFileSync(entry.file, 'utf-8');
    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${entry.downloadName}"`);
      res.send(content);
      return;
    }
    res.json({ ok: true, filename: entry.downloadName, content });
  });

  // Mount Vite middleware in dev, serve dist in prod
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/live' });

  wss.on('connection', (ws) => {
    wsClients.add(ws);
    if (latestSnapshot) {
      ws.send(JSON.stringify({ type: 'telemetry', data: latestSnapshot }));
    }
    ws.on('close', () => wsClients.delete(ws));
    ws.on('error', () => wsClients.delete(ws));
  });

  let pollTimer: NodeJS.Timeout | null = null;
  function restartPollingLoop(): void {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      void pollOnce();
    }, Math.max(500, settings.pollIntervalMs));
  }

  // Run initial poll and start loop
  await pollOnce();
  restartPollingLoop();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Cylinder Guard server listening on http://localhost:${PORT}`);
  });
}

void startServer();
