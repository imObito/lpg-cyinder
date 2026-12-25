import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { EnvHistoryChart, GasHistoryChart, WeightHistoryChart } from '../components/LiveChart';
import { computeAnalyticsSummary, estimateConsumption } from '../utils/calculations';
import { formatKg, formatUptime } from '../utils/formatters';
import type { TelemetryPoint, TimeRange } from '../types/telemetry';

const TIME_RANGES: { id: TimeRange; label: string }[] = [
  { id: '15m', label: '15 min' },
  { id: '1h', label: '1 hour' },
  { id: '6h', label: '6 hours' },
  { id: '24h', label: '24 hours' },
  { id: '7d', label: '7 days' },
];

export function Analytics() {
  const { settings, totalStored, uptimeSeconds, telemetry } = useApp();
  const [range, setRange] = useState<TimeRange>('1h');
  const [series, setSeries] = useState<TelemetryPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getHistory(range, 180)
      .then((res) => {
        if (active) setSeries(res.items);
      })
      .catch(() => {
        if (active) setSeries([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range]);

  const summary = computeAnalyticsSummary(series);
  const consumption = estimateConsumption(
    series,
    telemetry?.weight ?? settings.emptyCylinderWeightG,
    settings.emptyCylinderWeightG
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 rounded-md bg-[#16181D] border border-white/[0.08] overflow-x-auto max-w-full">
          {TIME_RANGES.map((tr) => (
            <button
              key={tr.id}
              type="button"
              onClick={() => setRange(tr.id)}
              className={`inline-flex min-h-[44px] items-center justify-center px-3.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                range === tr.id
                  ? 'bg-[#38BDF8] text-[#0F1115]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              {tr.label}
            </button>
          ))}
        </div>

        <a
          href={api.exportCsvUrl()}
          download="cylinder-guard-telemetry.csv"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 px-4 py-2 rounded-md border border-white/[0.12] bg-[#16181D] text-xs font-medium text-[#F4F4F5] hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-[#A1A1AA]" />
          Export Full CSV
        </a>
      </div>

      {/* Summary KPI Strip — clean 1px hairline grid across 2 / 3 / 6 columns */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-white/[0.08] border border-white/[0.08] rounded-lg overflow-hidden">
        {[
          { label: 'Average Gas ADC', value: `${summary.avgGas}` },
          { label: 'Peak Gas ADC', value: `${summary.peakGas}` },
          { label: 'Avg Weight', value: `${formatKg(summary.avgWeightG, 2)} kg` },
          {
            label: 'Daily Usage',
            value: consumption.dailyConsumptionG ? `${consumption.dailyConsumptionG} g/d` : 'Insufficient',
          },
          { label: 'Stored Readings', value: `${totalStored.toLocaleString('en-US')}` },
          { label: 'Gateway Uptime', value: formatUptime(uptimeSeconds) },
        ].map((item) => (
          <div key={item.label} className="bg-[#16181D] p-4 sm:p-5 min-w-0">
            <div className="text-[11px] text-[#71717A] truncate">{item.label}</div>
            <div className="mt-1.5 font-mono text-base font-semibold tabular-nums text-[#F4F4F5] truncate">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="glass-panel rounded-lg p-10 sm:p-12 text-center text-sm text-[#A1A1AA]">
          Loading telemetry history…
        </div>
      ) : series.length === 0 ? (
        <div className="glass-panel rounded-lg p-10 sm:p-12 text-center text-sm text-[#A1A1AA]">
          No telemetry points recorded for this window yet.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="glass-panel rounded-lg p-4 sm:p-6 lg:p-8">
            <div className="flex items-start justify-between gap-2 mb-6">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                  Gas Concentration History (MQ-6)
                </h2>
                <p className="text-xs text-[#71717A] mt-1">
                  Safe (&lt;{settings.gasWarningThreshold}) · Warning ({settings.gasWarningThreshold}–{settings.gasThreshold - 1}) · Danger (&ge;{settings.gasThreshold} ADC)
                </p>
              </div>
              <span className="text-xs font-mono text-[#71717A] tabular-nums shrink-0">
                {Math.min(60, series.length)} pts
              </span>
            </div>
            <GasHistoryChart
              data={series}
              warningThreshold={settings.gasWarningThreshold}
              alertThreshold={settings.gasThreshold}
              height={280}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <div className="glass-panel rounded-lg p-4 sm:p-6 lg:p-8">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Cylinder Weight History (kg)
              </h2>
              <p className="text-xs text-[#71717A] mt-1 mb-6">
                Smooth HX711 load-cell reading trend
              </p>
              <WeightHistoryChart data={series} height={240} />
            </div>

            <div className="glass-panel rounded-lg p-4 sm:p-6 lg:p-8">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Environmental Trends
              </h2>
              <p className="text-xs text-[#71717A] mt-1 mb-6">
                DHT11 Temperature (°C, light) · Humidity (%, blue)
              </p>
              <EnvHistoryChart data={series} height={240} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
