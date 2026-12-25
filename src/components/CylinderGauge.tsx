import { motion } from 'framer-motion';
import { formatKg } from '../utils/formatters';

interface CylinderGaugeProps {
  percentage: number;
  weightGrams: number;
  emptyWeightG: number;
  fullWeightG: number;
  estimateLabel: string;
  isTripped?: boolean;
  isGasAlert?: boolean;
  lastUpdated?: string;
}

export function CylinderGauge({
  percentage,
  weightGrams,
  emptyWeightG,
  fullWeightG,
  estimateLabel,
  isTripped = false,
  isGasAlert = false,
  lastUpdated,
}: CylinderGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const netLpgGrams = Math.max(0, weightGrams - emptyWeightG);
  const capacityGrams = Math.max(0, fullWeightG - emptyWeightG);

  const maxLiquidH = 160;
  const liquidH = (clamped / 100) * maxLiquidH;
  const liquidY = 228 - liquidH;

  const liquidColor = isGasAlert
    ? '#EF4444'
    : clamped <= 20
    ? '#F59E0B'
    : '#38BDF8';

  return (
    <div className="glass-panel rounded-lg p-4 sm:p-6 lg:p-8 flex flex-col justify-between h-full">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
            LPG Cylinder Level
          </h3>
          <p className="text-xs text-[#71717A] mt-1">
            HX711 load cell · Tare {formatKg(emptyWeightG, 1)} kg · Full {formatKg(fullWeightG, 1)} kg
          </p>
        </div>
        {lastUpdated && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
            <span
              className={`h-1.5 w-1.5 rounded-full ${isGasAlert ? 'bg-[#EF4444] animate-pulse' : 'bg-[#22C55E]'}`}
              aria-hidden="true"
            />
            Live
          </span>
        )}
      </div>

      <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-8 flex-1">
        {/* Flat Monochrome Cylinder Gauge */}
        <div className="relative shrink-0 w-[138px] h-[210px] flex items-center justify-center">
          <svg
            viewBox="0 0 180 272"
            className="w-full h-full"
            role="img"
            aria-label={`LPG cylinder at ${clamped}% remaining`}
          >
            <defs>
              <clipPath id="cyl-body-clip-min">
                <rect x="36" y="68" width="108" height="160" rx="26" />
              </clipPath>
            </defs>

            {/* Guard Collar */}
            <path
              d="M56 44 C56 22, 64 14, 90 14 C116 14, 124 22, 124 44 L124 56 L56 56 Z"
              fill="#1E2028"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="1.25"
            />
            <rect x="68" y="22" width="44" height="18" rx="5" fill="#0F1115" />
            <rect x="82" y="28" width="16" height="28" rx="2" fill="#3F3F46" />
            <rect x="76" y="26" width="28" height="5" rx="2" fill={isTripped ? '#EF4444' : '#38BDF8'} />

            {/* Neck */}
            <rect x="74" y="54" width="32" height="16" rx="3" fill="#27272A" />

            {/* Outer Shell */}
            <rect
              x="32"
              y="64"
              width="116"
              height="168"
              rx="29"
              fill="#1E2028"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="1.5"
            />

            {/* Interior Chamber */}
            <rect
              x="36"
              y="68"
              width="108"
              height="160"
              rx="26"
              fill="#0F1115"
            />

            {/* Dynamic Fill */}
            <g clipPath="url(#cyl-body-clip-min)">
              <motion.g
                initial={false}
                animate={{ y: liquidY }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              >
                <rect x="30" y="0" width="120" height="180" fill={liquidColor} fillOpacity="0.82" />
                <path
                  d="M0 0 Q18 -4, 36 0 T72 0 T108 0 T144 0 T180 0 T216 0 T252 0 V12 H0 Z"
                  fill={liquidColor}
                  fillOpacity="0.45"
                  className="animate-liquid-wave"
                />
                <line x1="36" y1="0" x2="144" y2="0" stroke="#F4F4F5" strokeWidth="1.25" strokeOpacity="0.65" />
              </motion.g>

              {[0.25, 0.5, 0.75].map((pct) => {
                const y = 228 - pct * maxLiquidH;
                return (
                  <g key={pct}>
                    <line x1="36" y1={y} x2="48" y2={y} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                    <line x1="132" y1={y} x2="144" y2={y} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                  </g>
                );
              })}
            </g>

            {/* Base Ring */}
            <path
              d="M48 228 L132 228 L138 250 C138 254, 134 257, 130 257 L50 257 C46 257, 42 254, 42 250 Z"
              fill="#1E2028"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="1.25"
            />

            <text
              x="90"
              y="148"
              textAnchor="middle"
              fill="#F4F4F5"
              fontSize="28"
              fontWeight="600"
              style={{ letterSpacing: '-0.02em' }}
            >
              {clamped}%
            </text>
            <text
              x="90"
              y="165"
              textAnchor="middle"
              fill="rgba(244,244,245,0.72)"
              className="font-mono"
              fontSize="8.5"
              letterSpacing="1.2"
            >
              REMAINING
            </text>
          </svg>
        </div>

        {/* Clean Numeric Readout */}
        <div className="space-y-4 text-center sm:text-left min-w-0">
          <div>
            <div className="font-mono text-3xl sm:text-[36px] font-semibold tabular-nums text-[#F4F4F5] leading-none tracking-[-0.02em]">
              {formatKg(weightGrams, 2)}{' '}
              <span className="text-base font-normal text-[#71717A]">kg</span>
            </div>
            <div className="mt-2 text-xs font-mono tabular-nums text-[#38BDF8] font-medium">
              {clamped}% REMAINING
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-[#A1A1AA]">
              Net LPG {formatKg(netLpgGrams, 2)} / {formatKg(capacityGrams, 1)} kg
            </div>
          </div>

          <div className="pt-4 border-t border-white/[0.08] space-y-2 text-xs">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <span className="text-[#71717A]">Autonomy</span>
              <span className="font-mono tabular-nums text-[#F4F4F5]">
                {estimateLabel}
              </span>
            </div>
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <span className="text-[#71717A]">Status</span>
              <span
                className={`font-medium ${
                  isGasAlert ? 'text-[#EF4444]' : clamped <= 20 ? 'text-[#F59E0B]' : 'text-[#22C55E]'
                }`}
              >
                {isGasAlert ? 'Leak Isolation Active' : clamped <= 20 ? 'Low LPG Reserve' : 'Healthy Reserve'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
