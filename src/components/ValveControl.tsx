import { motion } from 'framer-motion';
import { Lock, Unlock } from 'lucide-react';
import type { ValveState } from '../types/telemetry';
import { canOpenValve } from '../utils/safety';

interface ValveControlProps {
  valve: ValveState;
  positionConfirmed: boolean;
  tripped: boolean;
  gasAlert: boolean;
  lastAction: string;
  valveRunMs: number;
  busy: boolean;
  onOpen: () => void;
  onClose: () => void;
}

export function ValveControl({
  valve,
  positionConfirmed,
  tripped,
  gasAlert,
  lastAction,
  valveRunMs,
  busy,
  onOpen,
  onClose,
}: ValveControlProps) {
  const openCheck = canOpenValve(tripped, gasAlert, valve);

  const color =
    valve === 'OPEN'
      ? '#22C55E'
      : valve === 'CLOSED'
      ? '#EF4444'
      : valve === 'MOVING'
      ? '#F59E0B'
      : '#71717A';

  const bladeRotation = valve === 'OPEN' ? 0 : valve === 'CLOSED' ? 90 : 45;

  return (
    <div className="glass-panel rounded-lg p-4 sm:p-6 lg:p-8 flex flex-col justify-between h-full">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
            Motorized LPG Valve
          </h3>
          <p className="text-xs text-[#71717A] mt-1">
            L298N driver · IN1:26 · IN2:27 · ENA:33
          </p>
        </div>
        <span className="font-mono text-xs font-medium tabular-nums" style={{ color }}>
          {valve}
        </span>
      </div>

      <div className="my-6 flex flex-col items-center">
        <div className="w-full max-w-[240px] h-[136px] flex items-center justify-center">
          <svg
            viewBox="0 0 240 140"
            className="w-full h-full"
            role="img"
            aria-label={`Motorized valve commanded state: ${valve}`}
          >
            <rect x="12" y="56" width="66" height="28" rx="2" fill="#1E2028" stroke="rgba(255,255,255,0.1)" />
            <rect x="162" y="56" width="66" height="28" rx="2" fill="#1E2028" stroke="rgba(255,255,255,0.1)" />

            {valve === 'OPEN' && (
              <path
                d="M28 70 H62 M55 64 L62 70 L55 76 M178 70 H212 M205 64 L212 70 L205 76"
                stroke="#22C55E"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            <rect x="70" y="46" width="7" height="48" rx="1.5" fill="#27272A" />
            <rect x="163" y="46" width="7" height="48" rx="1.5" fill="#27272A" />

            <circle cx="120" cy="70" r="40" fill="#0F1115" stroke={color} strokeWidth="2" strokeOpacity="0.75" />
            <circle cx="120" cy="70" r="30" fill="#16181D" stroke="rgba(255,255,255,0.08)" />

            <rect x="113" y="12" width="14" height="18" rx="2" fill="#27272A" />
            <rect x="98" y="6" width="44" height="8" rx="2" fill="#3F3F46" />

            <motion.g
              initial={false}
              animate={{ rotate: valve === 'MOVING' ? [0, 90, 45] : bladeRotation }}
              transition={
                valve === 'MOVING'
                  ? { duration: 1.2, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0.5, ease: [0.16, 1, 0.3, 1] }
              }
              style={{ originX: '120px', originY: '70px' }}
            >
              <rect x="96" y="65" width="48" height="10" rx="5" fill={color} />
              <circle cx="120" cy="70" r="6" fill="#0F1115" stroke="#F4F4F5" strokeWidth="1.5" />
            </motion.g>

            <text
              x="120"
              y="128"
              textAnchor="middle"
              fill="#71717A"
              className="font-mono"
              fontSize="9.5"
            >
              {positionConfirmed ? 'POSITION CONFIRMED' : 'COMMANDED — NO POSITION SENSOR'}
            </text>
          </svg>
        </div>

        <div className="mt-4 w-full text-xs text-[#A1A1AA] space-y-2 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#71717A]">Last action</span>
            <span className="text-right truncate max-w-[200px] text-[#F4F4F5]">{lastAction}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#71717A]">Motor run duration</span>
            <span className="font-mono tabular-nums text-[#F4F4F5]">{valveRunMs} ms</span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy || !openCheck.allowed}
            onClick={onOpen}
            title={openCheck.allowed ? 'Command valve open' : openCheck.reason}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 py-2.5 px-3 rounded-md border border-white/[0.12] bg-transparent text-xs font-medium text-[#F4F4F5] hover:border-white/25 hover:bg-white/[0.04] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Unlock className="h-3.5 w-3.5 text-[#22C55E]" />
            <span>Open Valve</span>
          </button>
          <button
            type="button"
            disabled={busy || valve === 'MOVING'}
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 py-2.5 px-3 rounded-md border border-white/[0.12] bg-transparent text-xs font-medium text-[#F4F4F5] hover:border-[#EF4444]/50 hover:bg-[#EF4444]/[0.08] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Lock className="h-3.5 w-3.5 text-[#EF4444]" />
            <span>Close Valve</span>
          </button>
        </div>
        {!openCheck.allowed && (
          <p className="text-[11px] text-[#F59E0B] leading-snug">{openCheck.reason}</p>
        )}
      </div>
    </div>
  );
}
