import { useState } from 'react';
import { AlertOctagon, Loader2, RotateCcw, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ValveControl } from '../components/ValveControl';
import { LEDIndicators } from '../components/LEDIndicators';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { canPerformReset } from '../utils/safety';

type PendingAction = 'trip' | 'reset' | 'valve_open' | 'valve_close' | null;

export function ControlCenter() {
  const {
    telemetry,
    settings,
    executeTrip,
    executeReset,
    executeValveOpen,
    executeValveClose,
    clearSimulatedLeak,
  } = useApp();

  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const gas = telemetry?.gas ?? 0;
  const gasAlert = Boolean(telemetry?.gasAlert);
  const tripped = Boolean(telemetry?.tripped);
  const valve = telemetry?.valve ?? 'UNKNOWN';
  const resetCheck = canPerformReset(gasAlert, gas, settings.gasThreshold);

  const handleConfirm = async () => {
    if (!pendingAction) return;
    setBusy(true);
    setActionError(null);
    try {
      if (pendingAction === 'trip') {
        await executeTrip();
      } else if (pendingAction === 'reset') {
        const res = await executeReset();
        if (!res.ok) setActionError(res.message);
      } else if (pendingAction === 'valve_open') {
        const res = await executeValveOpen();
        if (!res.ok) setActionError(res.message);
      } else if (pendingAction === 'valve_close') {
        const res = await executeValveClose();
        if (!res.ok) setActionError(res.message);
      }
    } finally {
      setBusy(false);
      setPendingAction(null);
    }
  };

  const dialogConfig = (() => {
    switch (pendingAction) {
      case 'trip':
        return {
          title: 'Confirm Emergency Trip',
          description:
            'This will immediately command the Slave RX relay to TRIP (HIGH), latch the Red LED and buzzer, and energize the L298N motor to close the LPG valve.',
          confirmLabel: 'Trigger Emergency Trip',
          tone: 'danger' as const,
        };
      case 'reset':
        return {
          title: 'Confirm System Reset',
          description:
            'The Slave RX will verify gas-safe conditions before clearing the trip latch, silencing the alarm, setting relay LOW, and commanding the valve open.',
          confirmLabel: 'Confirm System Reset',
          tone: 'primary' as const,
        };
      case 'valve_open':
        return {
          title: 'Command Motorized Valve Open',
          description:
            'Verify that the surrounding area is safe before opening the LPG valve. Note: no physical position feedback sensor confirms final shaft angle.',
          confirmLabel: 'Open Valve',
          tone: 'warning' as const,
        };
      case 'valve_close':
        return {
          title: 'Command Motorized Valve Close',
          description:
            'Energizes the L298N actuator in the close direction for the configured duration.',
          confirmLabel: 'Close Valve',
          tone: 'danger' as const,
        };
      default:
        return null;
    }
  })();

  return (
    <div className="space-y-6 sm:space-y-8">
      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/[0.08] p-4 sm:px-5 sm:py-4 text-sm text-[#FCA5A5] flex items-start gap-2.5"
        >
          <ShieldAlert className="h-4 w-4 text-[#EF4444] shrink-0 mt-1" />
          <div>
            <span className="font-medium text-[#F4F4F5]">Command rejected by safety interlock:</span>{' '}
            {actionError}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        {/* Emergency Safety Panel */}
        <div className="lg:col-span-7 glass-panel rounded-lg p-4 sm:p-6 lg:p-8 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                  Emergency Safety Control Panel
                </h2>
                <p className="text-xs text-[#71717A] mt-1">
                  Supervisory commands sent exclusively through the gateway to Slave RX ({settings.mode.toUpperCase()} mode)
                </p>
              </div>
              <span
                className={`font-mono text-xs font-medium shrink-0 ${
                  gasAlert ? 'text-[#EF4444]' : tripped ? 'text-[#F59E0B]' : 'text-[#22C55E]'
                }`}
              >
                {gasAlert ? 'GAS ALERT' : tripped ? 'TRIPPED' : 'SAFE'}
              </span>
            </div>

            <div className="mt-6 sm:mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setActionError(null);
                  setPendingAction('trip');
                }}
                className="flex min-h-[120px] flex-col items-center justify-center text-center rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/[0.08] px-5 py-7 transition-colors hover:bg-[#EF4444]/[0.14] hover:border-[#EF4444]/80 disabled:opacity-50"
              >
                {busy && pendingAction === 'trip' ? (
                  <Loader2 className="h-6 w-6 animate-spin text-[#EF4444] mb-3" />
                ) : (
                  <AlertOctagon className="h-6 w-6 text-[#EF4444] mb-3" />
                )}
                <div className="text-sm font-semibold tracking-wide text-[#F4F4F5]">
                  EMERGENCY TRIP
                </div>
                <div className="mt-1 text-[11px] font-mono text-[#FCA5A5]">
                  CUT POWER &amp; CLOSE VALVE
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setActionError(null);
                  setPendingAction('reset');
                }}
                className={`flex min-h-[120px] flex-col items-center justify-center text-center rounded-lg border px-5 py-7 transition-colors disabled:opacity-50 ${
                  resetCheck.allowed
                    ? 'border-white/[0.14] bg-[#0F1115] hover:border-[#38BDF8]/60 hover:bg-white/[0.03]'
                    : 'border-white/[0.08] bg-[#0F1115]/60 opacity-70 hover:border-[#F59E0B]/40'
                }`}
              >
                {busy && pendingAction === 'reset' ? (
                  <Loader2 className="h-6 w-6 animate-spin text-[#38BDF8] mb-3" />
                ) : (
                  <RotateCcw className={`h-6 w-6 mb-3 ${resetCheck.allowed ? 'text-[#38BDF8]' : 'text-[#71717A]'}`} />
                )}
                <div className="text-sm font-semibold tracking-wide text-[#F4F4F5]">
                  SYSTEM RESET
                </div>
                <div className="mt-1 text-[11px] font-mono text-[#A1A1AA]">
                  RESTORE POWER &amp; OPEN VALVE
                </div>
              </button>
            </div>

            {!resetCheck.allowed && (
              <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#F59E0B] border-t border-white/[0.08] pt-4">
                <span>{resetCheck.reason}</span>
                {settings.mode === 'demo' && (
                  <button
                    type="button"
                    onClick={() => void clearSimulatedLeak()}
                    className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-md border border-white/[0.14] text-[#F4F4F5] font-medium hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                  >
                    Clear Simulated Gas
                  </button>
                )}
              </div>
            )}
          </div>

          <p className="mt-6 sm:mt-8 pt-5 border-t border-white/[0.08] text-xs text-[#71717A] leading-relaxed max-w-[65ch]">
            Safety interlock policy: physical emergency buttons on Slave RX (GPIO 22 Trip / GPIO 23 Reset) remain active even without Wi-Fi. A software reset cannot override an active gas alert.
          </p>
        </div>

        <div className="lg:col-span-5">
          <ValveControl
            valve={valve}
            positionConfirmed={Boolean(telemetry?.positionConfirmed)}
            tripped={tripped}
            gasAlert={gasAlert}
            lastAction={telemetry?.lastValveAction ?? 'Unknown'}
            valveRunMs={telemetry?.valveRunMs ?? settings.valveRunMs}
            busy={busy}
            onOpen={() => {
              setActionError(null);
              setPendingAction('valve_open');
            }}
            onClose={() => {
              setActionError(null);
              setPendingAction('valve_close');
            }}
          />
        </div>
      </div>

      <LEDIndicators
        tripped={tripped}
        gasAlert={gasAlert}
        deviceOnline={Boolean(telemetry?.slave.online)}
        mode={settings.mode}
      />

      <ConfirmDialog
        open={pendingAction !== null}
        title={dialogConfig?.title ?? ''}
        description={dialogConfig?.description ?? ''}
        confirmLabel={dialogConfig?.confirmLabel ?? 'Confirm'}
        tone={dialogConfig?.tone ?? 'danger'}
        loading={busy}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
