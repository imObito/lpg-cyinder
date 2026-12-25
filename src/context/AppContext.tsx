import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type PageId,
  type TelemetryPoint,
  type TelemetrySnapshot,
  type ToastItem,
} from '../types/telemetry';
import { api } from '../services/api';
import { useAlarm } from '../hooks/useAlarm';
import { useNotifications } from '../hooks/useNotifications';

const SETTINGS_CACHE_KEY = 'cylinder_guard_settings_v1';

interface AppContextValue {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  telemetry: TelemetrySnapshot | null;
  history: TelemetryPoint[];
  totalStored: number;
  settings: AppSettings;
  wsConnected: boolean;
  loading: boolean;
  error: string | null;
  muted: boolean;
  audioUnlocked: boolean;
  toggleMute: () => void;
  unlockAudio: () => void;
  notificationPermission: NotificationPermission;
  requestNotificationPermission: () => Promise<void>;
  toasts: ToastItem[];
  pushToast: (title: string, message: string, severity?: 'info' | 'warning' | 'critical') => void;
  dismissToast: (id: string) => void;
  refreshHistory: () => Promise<void>;
  updateSettings: (next: AppSettings) => Promise<boolean>;
  executeTrip: () => Promise<boolean>;
  executeReset: () => Promise<{ ok: boolean; message: string }>;
  executeValveOpen: () => Promise<{ ok: boolean; message: string }>;
  executeValveClose: () => Promise<{ ok: boolean; message: string }>;
  triggerSimulatedLeak: () => Promise<void>;
  clearSimulatedLeak: () => Promise<void>;
  resetDemoState: () => Promise<void>;
  uptimeSeconds: number;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadCachedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed, controlApiKey: '' };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [history, setHistory] = useState<TelemetryPoint[]>([]);
  const [totalStored, setTotalStored] = useState(0);
  const [settings, setSettings] = useState<AppSettings>(loadCachedSettings);
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uptimeSeconds, setUptimeSeconds] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const activeAlert = Boolean(telemetry?.gasAlert || (telemetry?.tripped && settings.alarmPolicy === 'latch' && telemetry.gasAlert));

  const { muted, audioUnlocked, toggleMute, unlockAudio } = useAlarm(Boolean(telemetry?.gasAlert));
  const {
    permission: notificationPermission,
    requestPermission: requestNotificationPermission,
    toasts,
    pushToast,
    dismissToast,
  } = useNotifications(telemetry);

  const refreshHistory = useCallback(async () => {
    try {
      const res = await api.getHistory('1h', 90);
      setHistory(res.items);
      setTotalStored(res.totalStored);
    } catch {
      // Non-fatal
    }
  }, []);

  // Initial load from backend (source of truth)
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [srvSettings, snap, hist, health] = await Promise.all([
          api.getSettings(),
          api.getTelemetry(),
          api.getHistory('1h', 90),
          api.getHealth(),
        ]);
        if (!active) return;
        setSettings(srvSettings);
        try {
          localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify({ ...srvSettings, controlApiKey: '' }));
        } catch {
          // Ignore storage quota errors
        }
        setTelemetry(snap);
        setHistory(hist.items);
        setTotalStored(hist.totalStored);
        setUptimeSeconds(health.uptimeSeconds);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to reach Cylinder Guard backend.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  // Periodic health uptime sync
  useEffect(() => {
    const id = window.setInterval(async () => {
      try {
        const h = await api.getHealth();
        setUptimeSeconds(h.uptimeSeconds);
        setTotalStored(h.storedTelemetry);
      } catch {
        // Ignore
      }
    }, 10_000);
    return () => window.clearInterval(id);
  }, []);

  // Real WebSocket live stream with reconnect
  useEffect(() => {
    let closed = false;
    function connect() {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/live`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!closed) setWsConnected(true);
      };
      ws.onmessage = (event) => {
        if (closed) return;
        try {
          const msg = JSON.parse(event.data) as { type: string; data?: TelemetrySnapshot };
          if (msg.type === 'telemetry' && msg.data) {
            const snap = msg.data;
            setTelemetry(snap);
            setError(null);
            setHistory((prev) => {
              const nextPt: TelemetryPoint = {
                id: prev.length > 0 ? prev[prev.length - 1].id + 1 : 1,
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
              };
              if (prev.length > 0 && prev[prev.length - 1].timestamp === snap.timestamp) {
                return prev;
              }
              return [...prev.slice(-89), nextPt];
            });
          }
        } catch {
          // Ignore malformed message
        }
      };
      ws.onclose = () => {
        if (closed) return;
        setWsConnected(false);
        reconnectTimerRef.current = window.setTimeout(connect, 2500);
      };
      ws.onerror = () => {
        ws.close();
      };
    }
    connect();
    return () => {
      closed = true;
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  const updateSettings = useCallback(
    async (next: AppSettings): Promise<boolean> => {
      try {
        const saved = await api.saveSettings(next);
        setSettings(saved);
        try {
          localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify({ ...saved, controlApiKey: '' }));
        } catch {
          // Ignore
        }
        pushToast('Settings saved', `Configuration persisted (${saved.mode.toUpperCase()} mode).`, 'info');
        const snap = await api.getTelemetry();
        setTelemetry(snap);
        return true;
      } catch (err) {
        pushToast('Save failed', err instanceof Error ? err.message : 'Unable to save settings.', 'critical');
        return false;
      }
    },
    [pushToast]
  );

  const executeTrip = useCallback(async () => {
    unlockAudio();
    try {
      const res = await api.trip();
      const snap = await api.getTelemetry();
      setTelemetry(snap);
      pushToast('Emergency trip executed', res.message, 'critical');
      return true;
    } catch (err) {
      pushToast('Trip failed', err instanceof Error ? err.message : 'Could not reach Slave RX.', 'critical');
      return false;
    }
  }, [pushToast, unlockAudio]);

  const executeReset = useCallback(async () => {
    unlockAudio();
    try {
      const res = await api.reset();
      const snap = await api.getTelemetry();
      setTelemetry(snap);
      pushToast('System reset confirmed', res.message, 'info');
      return { ok: true, message: res.message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reset rejected by hardware safety interlock.';
      pushToast('Reset rejected', msg, 'warning');
      return { ok: false, message: msg };
    }
  }, [pushToast, unlockAudio]);

  const executeValveOpen = useCallback(async () => {
    try {
      const res = await api.valveOpen();
      const snap = await api.getTelemetry();
      setTelemetry(snap);
      pushToast('Valve open commanded', res.message, 'info');
      return { ok: true, message: res.message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Valve open rejected.';
      pushToast('Valve open blocked', msg, 'warning');
      return { ok: false, message: msg };
    }
  }, [pushToast]);

  const executeValveClose = useCallback(async () => {
    try {
      const res = await api.valveClose();
      const snap = await api.getTelemetry();
      setTelemetry(snap);
      pushToast('Valve close commanded', res.message, 'warning');
      return { ok: true, message: res.message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Valve close failed.';
      pushToast('Valve close failed', msg, 'critical');
      return { ok: false, message: msg };
    }
  }, [pushToast]);

  const triggerSimulatedLeak = useCallback(async () => {
    unlockAudio();
    try {
      const res = await api.simulateGasLeak();
      setTelemetry(res.telemetry);
    } catch (err) {
      pushToast('Simulation blocked', err instanceof Error ? err.message : 'Only available in Demo mode.', 'warning');
    }
  }, [pushToast, unlockAudio]);

  const clearSimulatedLeak = useCallback(async () => {
    try {
      const res = await api.clearSimulatedLeak();
      setTelemetry(res.telemetry);
      pushToast('Simulated gas cleared', res.message, 'info');
    } catch (err) {
      pushToast('Error', err instanceof Error ? err.message : 'Unable to clear leak.', 'warning');
    }
  }, [pushToast]);

  const resetDemoState = useCallback(async () => {
    try {
      const res = await api.resetDemoState();
      setTelemetry(res.telemetry);
      pushToast('Demo state reset', res.message, 'info');
    } catch (err) {
      pushToast('Error', err instanceof Error ? err.message : 'Unable to reset demo state.', 'warning');
    }
  }, [pushToast]);

  const value = useMemo(
    () => ({
      activePage,
      setActivePage,
      settingsOpen,
      setSettingsOpen,
      mobileNavOpen,
      setMobileNavOpen,
      telemetry,
      history,
      totalStored,
      settings,
      wsConnected,
      loading,
      error,
      muted,
      audioUnlocked,
      toggleMute,
      unlockAudio,
      notificationPermission,
      requestNotificationPermission,
      toasts,
      pushToast,
      dismissToast,
      refreshHistory,
      updateSettings,
      executeTrip,
      executeReset,
      executeValveOpen,
      executeValveClose,
      triggerSimulatedLeak,
      clearSimulatedLeak,
      resetDemoState,
      uptimeSeconds,
    }),
    [
      activePage,
      settingsOpen,
      mobileNavOpen,
      telemetry,
      history,
      totalStored,
      settings,
      wsConnected,
      loading,
      error,
      muted,
      audioUnlocked,
      toggleMute,
      unlockAudio,
      notificationPermission,
      requestNotificationPermission,
      toasts,
      pushToast,
      dismissToast,
      refreshHistory,
      updateSettings,
      executeTrip,
      executeReset,
      executeValveOpen,
      executeValveClose,
      triggerSimulatedLeak,
      clearSimulatedLeak,
      resetDemoState,
      uptimeSeconds,
    ]
  );

  // Keep activeAlert variable acknowledged
  void activeAlert;

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
