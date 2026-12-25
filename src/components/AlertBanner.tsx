import { AlertTriangle, ShieldCheck, ShieldOff } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function AlertBanner() {
  const { telemetry, settings, setActivePage, clearSimulatedLeak, triggerSimulatedLeak } = useApp();

  const gasAlert = Boolean(telemetry?.gasAlert);
  const tripped = Boolean(telemetry?.tripped);
  const valve = telemetry?.valve ?? 'UNKNOWN';
  const isDemo = settings.mode === 'demo';

  if (gasAlert) {
    return (
      <section
        role="alert"
        aria-live="assertive"
        className="alert-pulse-critical rounded-lg border border-[#EF4444]/70 bg-[#EF4444]/[0.08] p-4 sm:px-6 sm:py-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-[#EF4444] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                CRITICAL LPG LEAK DETECTED
              </h2>
              <p className="mt-1 text-xs text-[#FCA5A5] flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                <span>Gas: {telemetry?.gas ?? 0} ADC (Limit {telemetry?.gasThreshold ?? settings.gasThreshold})</span>
                <span aria-hidden="true">·</span>
                <span>Relay: {tripped ? 'TRIPPED' : 'ARMING'}</span>
                <span aria-hidden="true">·</span>
                <span>Valve: {valve} (unconfirmed)</span>
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
            {isDemo && (
              <button
                type="button"
                onClick={() => void clearSimulatedLeak()}
                className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-md border border-white/[0.14] bg-transparent text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
              >
                Clear Simulated Gas
              </button>
            )}
            <button
              type="button"
              onClick={() => setActivePage('control')}
              className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-md bg-[#EF4444] text-xs font-medium text-white hover:bg-[#DC2626] transition-colors whitespace-nowrap shrink-0"
            >
              Open Control Center
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (tripped) {
    return (
      <section
        role="status"
        className="rounded-lg border border-[#F59E0B]/40 bg-[#16181D] p-4 sm:px-6 sm:py-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldOff className="h-5 w-5 text-[#F59E0B] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                SAFETY TRIP LATCHED — POWER CUT &amp; VALVE {valve}
              </h2>
              <p className="mt-1 text-xs text-[#A1A1AA] max-w-[65ch]">
                Gas is currently safe ({telemetry?.gas ?? 0} ADC). Perform an authorized System Reset in the Control Center to restore operation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('control')}
            className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-md border border-white/[0.14] text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
          >
            Go to Reset
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      role="status"
      className="rounded-lg border border-white/[0.08] bg-[#16181D] p-4 sm:px-6 sm:py-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-[#22C55E] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
              SYSTEM OPERATING NORMALLY
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              All safety parameters are within configured limits{' '}
              <span className="mx-1 text-[#52525B]" aria-hidden="true">·</span>{' '}
              Valve commanded: <span className="font-mono text-[#F4F4F5]">{valve}</span>
            </p>
          </div>
        </div>
        {isDemo && (
          <button
            type="button"
            onClick={() => void triggerSimulatedLeak()}
            className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-md border border-white/[0.12] bg-transparent text-xs font-medium text-[#F4F4F5] hover:border-white/25 hover:bg-white/[0.04] transition-colors whitespace-nowrap shrink-0"
          >
            Simulate Gas Leak
          </button>
        )}
      </div>
    </section>
  );
}
