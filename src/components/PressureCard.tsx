import { Settings2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { convertPressure } from '../utils/calculations';

export function PressureCard() {
  const { telemetry, settings, setSettingsOpen } = useApp();
  const rawPressure = telemetry?.pressure ?? settings.pressureDisplayValue;
  const displayValue = convertPressure(rawPressure, settings.pressureUnit);

  return (
    <div className="glass-panel glass-panel-hover rounded-lg p-4 sm:p-6 flex flex-col justify-between h-full">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#F4F4F5] truncate">
            Ambient Pressure
          </h3>
          <div className="mt-1 text-[11px] font-mono text-[#A1A1AA]">
            AVG / NOMINAL
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex h-11 w-11 -mr-2 -mt-2 items-center justify-center text-[#71717A] hover:text-[#F4F4F5] hover:bg-white/[0.04] rounded-md transition-colors shrink-0"
          aria-label="Configure pressure fallback value"
          title="Configure fallback value"
        >
          <Settings2 className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-6">
        <div className="font-mono text-3xl font-semibold tabular-nums text-[#F4F4F5] leading-none">
          {displayValue}
          <span className="ml-1.5 text-sm font-normal text-[#71717A]">
            {settings.pressureUnit}
          </span>
        </div>
        <p className="mt-3 text-xs text-[#A1A1AA] leading-relaxed">
          Fallback display value — BMP280 unavailable.
          {settings.pressureJitter ? ' Subtle ±0.2 jitter enabled.' : ' Static nominal mode.'}
        </p>
      </div>
    </div>
  );
}
