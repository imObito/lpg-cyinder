import { motion } from 'framer-motion';
import { classifyGasLevel } from '../utils/calculations';

interface GasGaugeProps {
  gasAdc: number;
  warningThreshold: number;
  alertThreshold: number;
  maxScale?: number;
}

export function GasGauge({
  gasAdc,
  warningThreshold,
  alertThreshold,
  maxScale = 4095,
}: GasGaugeProps) {
  const safeAdc = Math.max(0, Math.min(maxScale, Math.round(gasAdc)));
  const zone = classifyGasLevel(safeAdc, warningThreshold, alertThreshold);
  const ratio = safeAdc / maxScale;
  const angleDeg = -90 + ratio * 180;

  const zoneColor =
    zone === 'danger' ? '#EF4444' : zone === 'warning' ? '#F59E0B' : '#22C55E';
  const zoneLabel =
    zone === 'danger' ? 'DANGER' : zone === 'warning' ? 'WARNING' : 'SAFE';

  const cx = 150;
  const cy = 140;
  const r = 104;

  const polarToCartesian = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const arcPath = (startVal: number, endVal: number) => {
    const startDeg = -90 + (startVal / maxScale) * 180;
    const endDeg = -90 + (endVal / maxScale) * 180;
    const start = polarToCartesian(startDeg);
    const end = polarToCartesian(endDeg);
    const largeArc = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const warnClamped = Math.min(maxScale - 1, Math.max(1, warningThreshold));
  const alertClamped = Math.min(maxScale - 1, Math.max(warnClamped + 1, alertThreshold));
  const threshPt = polarToCartesian(-90 + (alertClamped / maxScale) * 180);

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 300 180"
        className="w-full max-w-[320px] h-auto"
        role="img"
        aria-label={`MQ-6 gas sensor reading ${safeAdc} ADC, status ${zoneLabel}`}
      >
        {/* Background Track Zones */}
        <path d={arcPath(0, warnClamped)} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" strokeLinecap="butt" />
        <path d={arcPath(warnClamped, alertClamped)} fill="none" stroke="rgba(245,158,11,0.22)" strokeWidth="12" strokeLinecap="butt" />
        <path d={arcPath(alertClamped, maxScale)} fill="none" stroke="rgba(239,68,68,0.24)" strokeWidth="12" strokeLinecap="butt" />

        {/* Active Progress Arc */}
        <path
          d={arcPath(0, safeAdc)}
          fill="none"
          stroke={zoneColor}
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* Threshold Marker Tick */}
        <circle cx={threshPt.x} cy={threshPt.y} r="4" fill="#F4F4F5" stroke="#EF4444" strokeWidth="1.5" />

        {/* Animated Needle */}
        <motion.g
          initial={false}
          animate={{ rotate: angleDeg }}
          transition={{ type: 'spring', stiffness: 120, damping: 18 }}
          style={{ originX: `${cx}px`, originY: `${cy}px` }}
        >
          <line
            x1={cx}
            y1={cy}
            x2={cx}
            y2={cy - r + 14}
            stroke="#F4F4F5"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </motion.g>
        <circle cx={cx} cy={cy} r="6" fill="#16181D" stroke={zoneColor} strokeWidth="2.5" />

        {/* Labels */}
        <text x="38" y="162" fill="#71717A" fontSize="10" className="font-mono">0</text>
        <text x="262" y="162" fill="#71717A" fontSize="10" textAnchor="end" className="font-mono">{maxScale}</text>
        <text
          x={cx}
          y={cy + 34}
          textAnchor="middle"
          fill="#F4F4F5"
          className="font-mono"
          fontSize="26"
          fontWeight="600"
        >
          {safeAdc}
        </text>
      </svg>

      <div className="mt-2 flex items-center gap-2 text-xs">
        <span className="font-medium tracking-wide" style={{ color: zoneColor }}>
          {zoneLabel}
        </span>
        <span aria-hidden="true" className="text-[#71717A]">·</span>
        <span className="text-[#A1A1AA] font-mono tabular-nums">
          Threshold {alertThreshold} ADC
        </span>
      </div>
    </div>
  );
}
