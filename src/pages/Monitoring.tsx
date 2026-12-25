import { useApp } from '../context/AppContext';
import { GasGauge } from '../components/GasGauge';
import { PressureCard } from '../components/PressureCard';
import { WeightHistoryChart } from '../components/LiveChart';
import { calculateRemainingPercentage } from '../utils/calculations';
import { formatDateTime, formatGrams, formatKg, formatRelativeTime } from '../utils/formatters';

export function Monitoring() {
  const { telemetry, history, settings } = useApp();

  const gas = telemetry?.gas ?? 0;
  const weight = telemetry?.weight ?? 0;
  const pct = calculateRemainingPercentage(
    weight,
    settings.emptyCylinderWeightG,
    settings.fullCylinderWeightG
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <div className="lg:col-span-5 glass-panel rounded-lg p-4 sm:p-6 lg:p-8 flex flex-col justify-between">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
              Gas Concentration Monitor
            </h2>
            <p className="text-xs text-[#71717A] mt-1">
              MQ-6 raw ADC input (GPIO 34) · Live WebSocket stream
            </p>
          </div>
          <div className="my-6">
            <GasGauge
              gasAdc={gas}
              warningThreshold={settings.gasWarningThreshold}
              alertThreshold={settings.gasThreshold}
            />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-4 border-t border-white/[0.08] text-center text-xs">
            <div>
              <div className="text-[#22C55E] font-medium">Safe</div>
              <div className="font-mono text-[#A1A1AA] tabular-nums mt-0.5">&lt; {settings.gasWarningThreshold}</div>
            </div>
            <div>
              <div className="text-[#F59E0B] font-medium">Warning</div>
              <div className="font-mono text-[#A1A1AA] tabular-nums mt-0.5">
                {settings.gasWarningThreshold}–{settings.gasThreshold - 1}
              </div>
            </div>
            <div>
              <div className="text-[#EF4444] font-medium">Danger</div>
              <div className="font-mono text-[#A1A1AA] tabular-nums mt-0.5">&ge; {settings.gasThreshold}</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 glass-panel rounded-lg p-4 sm:p-6 lg:p-8 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Cylinder Weight Monitor
              </h2>
              <p className="text-xs text-[#71717A] mt-1">
                Full: {formatGrams(settings.fullCylinderWeightG)} · Empty: {formatGrams(settings.emptyCylinderWeightG)}
              </p>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <div className="font-mono text-2xl font-semibold tabular-nums text-[#F4F4F5]">
                {formatKg(weight, 2)} kg
              </div>
              <div className="text-xs font-mono text-[#38BDF8] tabular-nums mt-0.5">
                {Math.round(pct)}% remaining · {formatGrams(weight)}
              </div>
            </div>
          </div>

          <div className="mt-6">
            <WeightHistoryChart data={history} height={224} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <div className="lg:col-span-4 glass-panel rounded-lg p-4 sm:p-6 space-y-5">
          <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#F4F4F5]">
            Environment Readings
          </h2>
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <span className="text-[#A1A1AA]">Temperature (DHT11)</span>
              <span className="font-mono font-medium tabular-nums text-[#F4F4F5] shrink-0">
                {(telemetry?.temp ?? 0).toFixed(1)} °C
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <span className="text-[#A1A1AA]">Humidity (DHT11)</span>
              <span className="font-mono font-medium tabular-nums text-[#F4F4F5] shrink-0">
                {(telemetry?.hum ?? 0).toFixed(1)} %
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#A1A1AA]">BMP280 Sensor</span>
              <span className="font-mono text-xs text-[#71717A] shrink-0">Unavailable</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4">
          <PressureCard />
        </div>

        <div className="lg:col-span-4 glass-panel rounded-lg p-4 sm:p-6 space-y-4">
          <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#F4F4F5]">
            Device Telemetry Info
          </h2>
          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#71717A]">Master TX</dt>
              <dd className="font-mono text-[#F4F4F5] tabular-nums">
                {settings.masterIp}:{settings.masterPort}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#71717A]">Slave RX</dt>
              <dd className="font-mono text-[#F4F4F5] tabular-nums">
                {settings.slaveIp}:{settings.slavePort}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#71717A]">Poll Interval</dt>
              <dd className="font-mono text-[#F4F4F5] tabular-nums">{settings.pollIntervalMs} ms</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#71717A]">Master Status</dt>
              <dd className={telemetry?.master.online ? 'text-[#22C55E] font-medium' : 'text-[#EF4444] font-medium'}>
                {telemetry?.master.online ? (settings.mode === 'demo' ? 'Connected (Demo)' : 'Online') : 'Disconnected'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#71717A]">Slave Status</dt>
              <dd className={telemetry?.slave.online ? 'text-[#22C55E] font-medium' : 'text-[#EF4444] font-medium'}>
                {telemetry?.slave.online ? (settings.mode === 'demo' ? 'Connected (Demo)' : 'Online') : 'Disconnected'}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.08]">
              <dt className="text-[#71717A]">Last Update</dt>
              <dd className="font-mono text-[#A1A1AA] tabular-nums text-right">
                {formatRelativeTime(telemetry?.timestamp)} · {formatDateTime(telemetry?.timestamp)}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
