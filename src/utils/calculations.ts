import type { PressureUnit, TelemetryPoint } from '../types/telemetry';

export type GasZone = 'safe' | 'warning' | 'danger';

export function safeNumber(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function calculateRemainingPercentage(
  currentWeightG: number,
  emptyWeightG: number,
  fullWeightG: number
): number {
  const current = safeNumber(currentWeightG, 0);
  const empty = safeNumber(emptyWeightG, 0);
  const full = safeNumber(fullWeightG, 0);
  const span = full - empty;
  if (span <= 0) {
    return 0;
  }
  const raw = ((current - empty) / span) * 100;
  return Math.max(0, Math.min(100, raw));
}

export function classifyGasLevel(
  gasAdc: number,
  warningThreshold: number,
  alertThreshold: number
): GasZone {
  const adc = safeNumber(gasAdc, 0);
  const warn = safeNumber(warningThreshold, 1200);
  const danger = safeNumber(alertThreshold, 1800);
  if (adc >= danger) return 'danger';
  if (adc >= warn) return 'warning';
  return 'safe';
}

export interface ConsumptionEstimate {
  daysLeft: number | null;
  dailyConsumptionG: number | null;
  label: string;
}

/**
 * Estimates remaining days strictly from recorded weight drop over elapsed time.
 * Never fabricates a number when history is too short or weight hasn't declined.
 */
export function estimateConsumption(
  history: Pick<TelemetryPoint, 'timestamp' | 'weight'>[],
  currentWeightG: number,
  emptyWeightG: number
): ConsumptionEstimate {
  if (!history || history.length < 10) {
    return {
      daysLeft: null,
      dailyConsumptionG: null,
      label: 'INSUFFICIENT HISTORY',
    };
  }

  const first = history[0];
  const last = history[history.length - 1];
  const t0 = Date.parse(first.timestamp);
  const t1 = Date.parse(last.timestamp);
  const elapsedHours = (t1 - t0) / (1000 * 60 * 60);

  if (!Number.isFinite(elapsedHours) || elapsedHours < 0.25) {
    return {
      daysLeft: null,
      dailyConsumptionG: null,
      label: 'INSUFFICIENT HISTORY',
    };
  }

  const droppedG = safeNumber(first.weight, 0) - safeNumber(last.weight, 0);
  if (droppedG <= 5) {
    return {
      daysLeft: null,
      dailyConsumptionG: null,
      label: 'INSUFFICIENT HISTORY',
    };
  }

  const dailyG = (droppedG / elapsedHours) * 24;
  const remainingG = Math.max(0, safeNumber(currentWeightG, 0) - safeNumber(emptyWeightG, 0));

  if (dailyG <= 1) {
    return {
      daysLeft: null,
      dailyConsumptionG: null,
      label: 'INSUFFICIENT HISTORY',
    };
  }

  const days = Math.min(999, Math.max(0, Math.round(remainingG / dailyG)));
  return {
    daysLeft: days,
    dailyConsumptionG: Math.round(dailyG),
    label: `ESTIMATED ${days} ${days === 1 ? 'DAY' : 'DAYS'} LEFT`,
  };
}

export function convertPressure(valueHpa: number, unit: PressureUnit): number {
  const val = safeNumber(valueHpa, 0);
  if (unit === 'kPa') return Number((val * 0.1).toFixed(2));
  if (unit === 'psi') return Number((val * 0.0145038).toFixed(2));
  return Number(val.toFixed(1));
}

export function computeWeightDelta(
  history: Pick<TelemetryPoint, 'weight'>[],
  currentWeightG: number
): number {
  if (!history || history.length < 2) return 0;
  const prev = safeNumber(history[Math.max(0, history.length - 2)].weight, currentWeightG);
  return Number((safeNumber(currentWeightG, 0) - prev).toFixed(1));
}

export function computeAnalyticsSummary(history: TelemetryPoint[]) {
  if (!history.length) {
    return {
      avgGas: 0,
      peakGas: 0,
      avgWeightG: 0,
      avgTemp: 0,
      avgHum: 0,
      count: 0,
    };
  }
  let gasSum = 0;
  let peakGas = 0;
  let weightSum = 0;
  let tempSum = 0;
  let humSum = 0;

  for (const pt of history) {
    const g = safeNumber(pt.gas, 0);
    gasSum += g;
    if (g > peakGas) peakGas = g;
    weightSum += safeNumber(pt.weight, 0);
    tempSum += safeNumber(pt.temp, 0);
    humSum += safeNumber(pt.hum, 0);
  }
  const n = history.length;
  return {
    avgGas: Math.round(gasSum / n),
    peakGas,
    avgWeightG: Math.round(weightSum / n),
    avgTemp: Number((tempSum / n).toFixed(1)),
    avgHum: Number((humSum / n).toFixed(1)),
    count: n,
  };
}
