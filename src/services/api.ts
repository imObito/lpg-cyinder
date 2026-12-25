import type {
  AppSettings,
  ControlResponse,
  EventRecord,
  TelemetryPoint,
  TelemetrySnapshot,
  TestConnectionResult,
  TimeRange,
} from '../types/telemetry';

let sessionApiKey = '';

export function setSessionApiKey(key: string): void {
  sessionApiKey = key.trim();
}

export function getSessionApiKey(): string {
  return sessionApiKey;
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  includeAuthKey = false
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (includeAuthKey && sessionApiKey) {
    headers.set('X-API-Key', sessionApiKey);
  }

  const resp = await fetch(url, { ...options, headers });
  const text = await resp.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!resp.ok) {
    const msg =
      (typeof data.message === 'string' && data.message) ||
      (typeof data.detail === 'string' && data.detail) ||
      `Request failed (${resp.status})`;
    const error = new Error(msg) as Error & { status?: number };
    error.status = resp.status;
    throw error;
  }

  return data as T;
}

export const api = {
  getHealth: () =>
    requestJson<{
      status: string;
      uptimeSeconds: number;
      mode: string;
      websocketClients: number;
      storedTelemetry: number;
      storedEvents: number;
    }>('/api/health'),

  getTelemetry: () => requestJson<TelemetrySnapshot>('/api/telemetry'),

  getHistory: (range: TimeRange = '1h', limit = 120) =>
    requestJson<{ items: TelemetryPoint[]; count: number; totalStored: number; range: string }>(
      `/api/telemetry/history?range=${encodeURIComponent(range)}&limit=${limit}`
    ),

  getEvents: (params: {
    search?: string;
    category?: string;
    severity?: string;
    mode?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.category && params.category !== 'all') q.set('category', params.category);
    if (params.severity && params.severity !== 'all') q.set('severity', params.severity);
    if (params.mode && params.mode !== 'all') q.set('mode', params.mode);
    if (params.from) q.set('from', params.from);
    if (params.to) q.set('to', params.to);
    q.set('limit', String(params.limit ?? 50));
    q.set('offset', String(params.offset ?? 0));
    return requestJson<{ items: EventRecord[]; total: number; limit: number; offset: number }>(
      `/api/events?${q.toString()}`
    );
  },

  getSettings: () => requestJson<AppSettings>('/api/settings'),

  saveSettings: (settings: AppSettings) =>
    requestJson<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  testMaster: () =>
    requestJson<TestConnectionResult>('/api/settings/test-master', { method: 'POST' }),

  testSlave: () =>
    requestJson<TestConnectionResult>('/api/settings/test-slave', { method: 'POST' }),

  trip: () =>
    requestJson<ControlResponse>('/api/control/trip', { method: 'POST' }, true),

  reset: () =>
    requestJson<ControlResponse>('/api/control/reset', { method: 'POST' }, true),

  valveOpen: () =>
    requestJson<ControlResponse>('/api/control/valve/open', { method: 'POST' }, true),

  valveClose: () =>
    requestJson<ControlResponse>('/api/control/valve/close', { method: 'POST' }, true),

  startDemo: () =>
    requestJson<{ ok: boolean; mode: string; telemetry: TelemetrySnapshot }>('/api/demo/start', {
      method: 'POST',
    }),

  stopDemo: () =>
    requestJson<{ ok: boolean; mode: string; telemetry: TelemetrySnapshot }>('/api/demo/stop', {
      method: 'POST',
    }),

  simulateGasLeak: () =>
    requestJson<{ ok: boolean; message: string; telemetry: TelemetrySnapshot }>('/api/demo/gas-leak', {
      method: 'POST',
    }),

  clearSimulatedLeak: () =>
    requestJson<{ ok: boolean; message: string; telemetry: TelemetrySnapshot }>('/api/demo/clear-leak', {
      method: 'POST',
    }),

  resetDemoState: () =>
    requestJson<{ ok: boolean; message: string; telemetry: TelemetrySnapshot }>('/api/demo/reset', {
      method: 'POST',
    }),

  getFirmware: (target: 'tx' | 'rx') =>
    requestJson<{ ok: boolean; filename: string; content: string }>(`/api/firmware/${target}`),

  exportCsvUrl: () => '/api/export/csv',
};
