export type OperatingMode = 'demo' | 'hardware';
export type ValveState = 'OPEN' | 'CLOSED' | 'MOVING' | 'UNKNOWN';
export type Severity = 'info' | 'warning' | 'critical';
export type EventSource = 'Hardware' | 'Dashboard' | 'System';
export type PressureUnit = 'hPa' | 'kPa' | 'psi';
export type TimeRange = '15m' | '1h' | '6h' | '24h' | '7d';

export type PageId =
  | 'overview'
  | 'monitoring'
  | 'control'
  | 'analytics'
  | 'events'
  | 'devices';

export interface AppSettings {
  mode: OperatingMode;
  masterIp: string;
  masterPort: number;
  slaveIp: string;
  slavePort: number;
  pollIntervalMs: number;
  connectionTimeoutMs: number;
  gasThreshold: number;
  gasWarningThreshold: number;
  fullCylinderWeightG: number;
  emptyCylinderWeightG: number;
  pressureDisplayValue: number;
  pressureUnit: PressureUnit;
  pressureJitter: boolean;
  loadCellCalibrationFactor: number;
  valveRunMs: number;
  valveMoveTimeoutMs: number;
  alarmPolicy: 'latch' | 'auto';
  controlApiKey: string;
}

export interface DeviceStatus {
  online: boolean;
  ip: string;
  port: number;
  lastSeen: string | null;
  lastError: string | null;
  latencyMs: number | null;
}

export interface TelemetrySnapshot {
  timestamp: string;
  mode: OperatingMode;
  temp: number;
  hum: number;
  pressure: number;
  pressureSource: 'AVG_NOMINAL';
  weight: number;
  gas: number;
  gasThreshold: number;
  alert: boolean;
  tripped: boolean;
  gasAlert: boolean;
  valve: ValveState;
  positionConfirmed: boolean;
  motorRunning: boolean;
  lastValveAction: string;
  valveRunMs: number;
  dhtOk: boolean;
  hx711Ok: boolean;
  bmp280Status: 'unavailable';
  master: DeviceStatus;
  slave: DeviceStatus;
}

export interface TelemetryPoint {
  id: number;
  timestamp: string;
  mode: OperatingMode;
  temp: number;
  hum: number;
  pressure: number;
  pressureSource: 'AVG_NOMINAL';
  weight: number;
  gas: number;
  alert: boolean;
  tripped: boolean;
  gasAlert: boolean;
  valve: ValveState;
  masterOnline?: boolean;
  slaveOnline?: boolean;
}

export interface EventRecord {
  id: number;
  timestamp: string;
  category: string;
  severity: Severity;
  source: EventSource;
  device: string;
  description: string;
  mode: OperatingMode;
}

export interface ControlResponse {
  ok: boolean;
  message: string;
  tripped: boolean;
  gasAlert: boolean;
  valve: ValveState;
  positionConfirmed: boolean;
}

export interface TestConnectionResult {
  ok: boolean;
  device: string;
  ip: string;
  port: number;
  latencyMs: number | null;
  message: string;
}

export interface ToastItem {
  id: string;
  title: string;
  message: string;
  severity: Severity;
}

export const DEFAULT_SETTINGS: AppSettings = {
  mode: 'demo',
  masterIp: '192.168.1.40',
  masterPort: 80,
  slaveIp: '192.168.1.50',
  slavePort: 80,
  pollIntervalMs: 1500,
  connectionTimeoutMs: 2000,
  gasThreshold: 1800,
  gasWarningThreshold: 1200,
  fullCylinderWeightG: 29500,
  emptyCylinderWeightG: 15300,
  pressureDisplayValue: 126,
  pressureUnit: 'hPa',
  pressureJitter: false,
  loadCellCalibrationFactor: 420,
  valveRunMs: 1500,
  valveMoveTimeoutMs: 4000,
  alarmPolicy: 'latch',
  controlApiKey: '',
};
