import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatTimeShort } from '../utils/formatters';
import type { TelemetryPoint } from '../types/telemetry';

const TOOLTIP_STYLE = {
  backgroundColor: '#16181D',
  borderColor: 'rgba(255,255,255,0.12)',
  borderRadius: '6px',
  fontSize: '12px',
  fontFamily: 'JetBrains Mono',
  color: '#F4F4F5',
};

interface GasHistoryChartProps {
  data: TelemetryPoint[];
  warningThreshold: number;
  alertThreshold: number;
  height?: number;
}

export function GasHistoryChart({
  data,
  warningThreshold,
  alertThreshold,
  height = 240,
}: GasHistoryChartProps) {
  const chartData = data.slice(-60).map((d) => ({
    time: formatTimeShort(d.timestamp),
    gas: d.gas,
  }));

  const maxObserved = chartData.reduce((m, d) => Math.max(m, d.gas), 0);
  const yMax = Math.max(alertThreshold + 500, maxObserved + 200, 2200);

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 34, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="gasAreaFillMin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.14} />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <ReferenceArea y1={warningThreshold} y2={alertThreshold} fill="#F59E0B" fillOpacity={0.03} />
          <ReferenceArea y1={alertThreshold} y2={yMax} fill="#EF4444" fillOpacity={0.04} />
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis
            dataKey="time"
            stroke="#71717A"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
            minTickGap={32}
          />
          <YAxis
            domain={[0, yMax]}
            stroke="#71717A"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: '#A1A1AA', marginBottom: '4px' }} />
          <ReferenceLine
            y={alertThreshold}
            stroke="#EF4444"
            strokeDasharray="4 4"
            strokeWidth={1.25}
            label={{
              value: `Alert ${alertThreshold}`,
              fill: '#A1A1AA',
              fontSize: 10,
              position: 'insideTopRight',
            }}
          />
          <Area
            type="monotone"
            dataKey="gas"
            name="Gas ADC"
            stroke="#38BDF8"
            strokeWidth={1.75}
            fill="url(#gasAreaFillMin)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

interface WeightHistoryChartProps {
  data: TelemetryPoint[];
  height?: number;
}

export function WeightHistoryChart({ data, height = 240 }: WeightHistoryChartProps) {
  const chartData = data.slice(-60).map((d) => ({
    time: formatTimeShort(d.timestamp),
    weightKg: Number((d.weight / 1000).toFixed(3)),
  }));

  const vals = chartData.map((d) => d.weightKg);
  const minW = vals.length ? Math.floor((Math.min(...vals) - 0.2) * 10) / 10 : 0;
  const maxW = vals.length ? Math.ceil((Math.max(...vals) + 0.2) * 10) / 10 : 30;

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 34, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="weightAreaFillMin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A1A1AA" stopOpacity={0.14} />
              <stop offset="100%" stopColor="#A1A1AA" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis
            dataKey="time"
            stroke="#71717A"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
            minTickGap={32}
          />
          <YAxis
            domain={[Math.max(0, minW), maxW]}
            stroke="#71717A"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Area
            type="monotone"
            dataKey="weightKg"
            name="Weight (kg)"
            stroke="#E4E4E7"
            strokeWidth={1.75}
            fill="url(#weightAreaFillMin)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

interface EnvHistoryChartProps {
  data: TelemetryPoint[];
  height?: number;
}

export function EnvHistoryChart({ data, height = 240 }: EnvHistoryChartProps) {
  const chartData = data.slice(-60).map((d) => ({
    time: formatTimeShort(d.timestamp),
    temp: d.temp,
    hum: d.hum,
  }));

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 10, right: 34, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis
            dataKey="time"
            stroke="#71717A"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
            minTickGap={32}
          />
          <YAxis
            yAxisId="temp"
            stroke="#71717A"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={false}
            domain={['dataMin - 2', 'dataMax + 2']}
          />
          <YAxis
            yAxisId="hum"
            orientation="right"
            stroke="#71717A"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={false}
            domain={[0, 100]}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="temp"
            name="Temp (°C)"
            stroke="#E4E4E7"
            strokeWidth={1.75}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            yAxisId="hum"
            type="monotone"
            dataKey="hum"
            name="Humidity (%)"
            stroke="#38BDF8"
            strokeWidth={1.75}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
