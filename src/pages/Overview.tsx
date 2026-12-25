import { motion } from 'framer-motion';
import { useApp } from '../context/AppContext';
import { AlertBanner } from '../components/AlertBanner';
import { CylinderGauge } from '../components/CylinderGauge';
import { PressureCard } from '../components/PressureCard';
import { LEDIndicators } from '../components/LEDIndicators';
import { GasHistoryChart } from '../components/LiveChart';
import {
  calculateRemainingPercentage,
  classifyGasLevel,
  computeWeightDelta,
  estimateConsumption,
} from '../utils/calculations';
import { formatGrams, formatKg } from '../utils/formatters';

export function Overview() {
  const { telemetry, history, settings, setActivePage } = useApp();

  const gas = telemetry?.gas ?? 0;
  const weight = telemetry?.weight ?? 0;
  const temp = telemetry?.temp ?? 0;
  const hum = telemetry?.hum ?? 0;
  const gasZone = classifyGasLevel(gas, settings.gasWarningThreshold, settings.gasThreshold);
  const pct = calculateRemainingPercentage(weight, settings.emptyCylinderWeightG, settings.fullCylinderWeightG);
  const deltaG = computeWeightDelta(history, weight);
  const estimate = estimateConsumption(history, weight, settings.emptyCylinderWeightG);

  const gasColor =
    gasZone === 'danger' ? '#EF4444' : gasZone === 'warning' ? '#F59E0B' : '#22C55E';
  const gasLabel =
    gasZone === 'danger' ? 'DANGER' : gasZone === 'warning' ? 'WARNING' : 'SAFE';

  const gasBarPct = Math.max(0, Math.min(100, (gas / 4095) * 100));
  const thresholdMarkerPct = Math.max(0, Math.min(100, (settings.gasThreshold / 4095) * 100));

  return (
    <div className="space-y-6 sm:space-y-8">
      <AlertBanner />

      {/* Top 4 Telemetry Cards — clean typographic KPIs, no decorative icon boxes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {/* Gas Concentration */}
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="glass-panel glass-panel-hover rounded-lg p-4 sm:p-6 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#A1A1AA]">Gas Concentration</div>
              <div className="mt-0.5 text-[11px] font-mono text-[#71717A]">MQ-6 · GPIO 34</div>
            </div>
            <span className="text-[11px] font-medium tracking-wide shrink-0" style={{ color: gasColor }}>
              {gasLabel}
            </span>
          </div>

          <div className="mt-6">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[clamp(1.625rem,1.35rem+0.8vw,2rem)] font-semibold tabular-nums text-[#F4F4F5] leading-none">
                {gas}
              </span>
              <span className="text-xs font-mono text-[#71717A]">ADC</span>
            </div>

            <div className="relative mt-4 h-1.5 w-full rounded-full bg-white/[0.08]">
              <motion.div
                initial={false}
                animate={{ width: `${gasBarPct}%` }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                className="h-full rounded-full"
                style={{ backgroundColor: gasColor }}
              />
              <span
                aria-hidden="true"
                title={`Alert threshold: ${settings.gasThreshold} ADC`}
                className="absolute -top-1 bottom-[-4px] w-[1.5px] bg-[#F4F4F5]"
                style={{ left: `${thresholdMarkerPct}%` }}
              />
            </div>
            <div className="mt-1.5 relative h-4 text-[11px] font-mono text-[#71717A] tabular-nums">
              <span className="absolute left-0">0</span>
              <span
                className="absolute -translate-x-1/2 text-[#A1A1AA] whitespace-nowrap"
                style={{ left: `${thresholdMarkerPct}%` }}
              >
                {settings.gasThreshold}
              </span>
              <span className="absolute right-0">4095</span>
            </div>
          </div>
        </motion.div>

        {/* Cylinder Weight */}
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, delay: 0.03 }}
          className="glass-panel glass-panel-hover rounded-lg p-4 sm:p-6 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#A1A1AA]">Cylinder Weight</div>
              <div className="mt-0.5 text-[11px] font-mono text-[#71717A]">HX711 · 18/19</div>
            </div>
            <span className="text-xs font-mono font-medium tabular-nums text-[#38BDF8] shrink-0">
              {Math.round(pct)}%
            </span>
          </div>

          <div className="mt-6">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[clamp(1.625rem,1.35rem+0.8vw,2rem)] font-semibold tabular-nums text-[#F4F4F5] leading-none">
                {formatKg(weight, 2)}
              </span>
              <span className="text-xs font-mono text-[#71717A]">kg</span>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs font-mono tabular-nums text-[#71717A]">
              <span>{formatGrams(weight)}</span>
              <span className={deltaG < 0 ? 'text-[#F59E0B]' : 'text-[#71717A]'}>
                {deltaG > 0 ? `+${deltaG}` : deltaG} g
              </span>
            </div>
          </div>
        </motion.div>

        {/* Temperature */}
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, delay: 0.06 }}
          className="glass-panel glass-panel-hover rounded-lg p-4 sm:p-6 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#A1A1AA]">Temperature</div>
              <div className="mt-0.5 text-[11px] font-mono text-[#71717A]">DHT11 · GPIO 4</div>
            </div>
            <span className="text-[11px] font-medium text-[#22C55E] shrink-0">
              {telemetry?.dhtOk === false ? 'Fallback' : temp > 40 ? 'Elevated' : 'Nominal'}
            </span>
          </div>

          <div className="mt-6">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-[clamp(1.625rem,1.35rem+0.8vw,2rem)] font-semibold tabular-nums text-[#F4F4F5] leading-none">
                {temp.toFixed(1)}
              </span>
              <span className="text-sm font-mono text-[#71717A]">°C</span>
            </div>
            <p className="mt-4 text-xs text-[#71717A]">
              Ambient enclosure sensor reading
            </p>
          </div>
        </motion.div>

        {/* Humidity */}
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, delay: 0.09 }}
          className="glass-panel glass-panel-hover rounded-lg p-4 sm:p-6 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#A1A1AA]">Humidity</div>
              <div className="mt-0.5 text-[11px] font-mono text-[#71717A]">DHT11 · GPIO 4</div>
            </div>
            <span className="text-[11px] font-medium text-[#22C55E] shrink-0">
              {hum > 75 ? 'High' : 'Nominal'}
            </span>
          </div>

          <div className="mt-6">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-[clamp(1.625rem,1.35rem+0.8vw,2rem)] font-semibold tabular-nums text-[#F4F4F5] leading-none">
                {Math.round(hum)}
              </span>
              <span className="text-sm font-mono text-[#71717A]">%</span>
            </div>
            <p className="mt-4 text-xs text-[#71717A]">
              Relative atmospheric humidity
            </p>
          </div>
        </motion.div>
      </div>

      {/* Main Row: Cylinder Gauge + Gas Trend Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <div className="lg:col-span-5">
          <CylinderGauge
            percentage={pct}
            weightGrams={weight}
            emptyWeightG={settings.emptyCylinderWeightG}
            fullWeightG={settings.fullCylinderWeightG}
            estimateLabel={estimate.label}
            isTripped={telemetry?.tripped}
            isGasAlert={telemetry?.gasAlert}
            lastUpdated={telemetry?.timestamp}
          />
        </div>

        <div className="lg:col-span-7 glass-panel rounded-lg p-4 sm:p-6 lg:p-8 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-4">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                MQ-6 Gas Concentration Trend
              </h3>
              <p className="text-xs text-[#71717A] mt-1">
                Last {Math.min(60, history.length)} telemetry readings · Alert line at {settings.gasThreshold} ADC
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('analytics')}
              className="inline-flex min-h-[44px] items-center self-start sm:-mt-2.5 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] transition-colors whitespace-nowrap shrink-0"
            >
              View Analytics →
            </button>
          </div>
          <GasHistoryChart
            data={history}
            warningThreshold={settings.gasWarningThreshold}
            alertThreshold={settings.gasThreshold}
            height={236}
          />
        </div>
      </div>

      {/* Bottom Row: Pressure Fallback + LED Mirror */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <div className="lg:col-span-4">
          <PressureCard />
        </div>
        <div className="lg:col-span-8">
          <LEDIndicators
            tripped={Boolean(telemetry?.tripped)}
            gasAlert={Boolean(telemetry?.gasAlert)}
            deviceOnline={Boolean(telemetry?.slave.online)}
            mode={settings.mode}
          />
        </div>
      </div>
    </div>
  );
}
