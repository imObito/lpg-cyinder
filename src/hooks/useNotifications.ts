import { useCallback, useEffect, useRef, useState } from 'react';
import type { Severity, TelemetrySnapshot, ToastItem } from '../types/telemetry';

export function useNotifications(telemetry: TelemetrySnapshot | null) {
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const prevGasAlertRef = useRef(false);
  const prevTrippedRef = useRef(false);
  const prevMasterOnlineRef = useRef<boolean | null>(null);
  const prevSlaveOnlineRef = useRef<boolean | null>(null);

  const pushToast = useCallback((title: string, message: string, severity: Severity = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, title, message, severity }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, severity === 'critical' ? 6500 : 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      pushToast('Notifications unavailable', 'This browser does not support Web Notifications.', 'warning');
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    pushToast(
      result === 'granted' ? 'Browser alerts enabled' : 'Browser alerts blocked',
      result === 'granted'
        ? 'You will receive desktop notifications for gas leaks and device disconnects.'
        : 'Enable notifications in browser site settings to receive background safety alerts.',
      result === 'granted' ? 'info' : 'warning'
    );
  }, [pushToast]);

  const sendBrowserNotification = useCallback(
    (title: string, body: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission === 'granted') {
        try {
          new Notification(title, { body, icon: '/logo.svg', tag: title });
        } catch {
          // Ignore inside sandboxed iframes
        }
      }
    },
    []
  );

  // Deduplicated transition notifications
  useEffect(() => {
    if (!telemetry) return;

    if (telemetry.gasAlert && !prevGasAlertRef.current) {
      const msg = `Gas reading reached ${telemetry.gas} ADC (threshold ${telemetry.gasThreshold} ADC).`;
      pushToast('Critical LPG leak detected', msg, 'critical');
      sendBrowserNotification('Cylinder Guard — Gas Leak Detected', msg);
    } else if (!telemetry.gasAlert && prevGasAlertRef.current) {
      const msg = `Gas concentration returned to safe level (${telemetry.gas} ADC).`;
      pushToast('Gas level normal', msg, 'info');
      sendBrowserNotification('Cylinder Guard — Gas Level Safe', msg);
    }

    if (telemetry.tripped && !prevTrippedRef.current && !telemetry.gasAlert) {
      const msg = 'Safety relay latched and valve close commanded.';
      pushToast('Emergency trip activated', msg, 'warning');
      sendBrowserNotification('Cylinder Guard — Emergency Trip', msg);
    }

    if (telemetry.mode === 'hardware') {
      if (prevMasterOnlineRef.current === true && !telemetry.master.online) {
        const msg = `Lost communication with Master TX (${telemetry.master.ip}).`;
        pushToast('Master TX disconnected', msg, 'warning');
        sendBrowserNotification('Cylinder Guard — Master Offline', msg);
      }
      if (prevSlaveOnlineRef.current === true && !telemetry.slave.online) {
        const msg = `Lost communication with Slave RX (${telemetry.slave.ip}).`;
        pushToast('Slave RX disconnected', msg, 'warning');
        sendBrowserNotification('Cylinder Guard — Slave Offline', msg);
      }
    }

    prevGasAlertRef.current = telemetry.gasAlert;
    prevTrippedRef.current = telemetry.tripped;
    prevMasterOnlineRef.current = telemetry.master.online;
    prevSlaveOnlineRef.current = telemetry.slave.online;
  }, [telemetry, pushToast, sendBrowserNotification]);

  return { permission, requestPermission, toasts, pushToast, dismissToast };
}
