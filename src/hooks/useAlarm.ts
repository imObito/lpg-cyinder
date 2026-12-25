import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Web Audio API siren for critical gas leak alerts (no external audio assets).
 * Respects browser autoplay restrictions and provides instant mute/unmute.
 */
export function useAlarm(activeAlert: boolean) {
  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const intervalRef = useRef<number | null>(null);
  const mutedRef = useRef(muted);

  mutedRef.current = muted;

  const ensureContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume().then(() => setAudioUnlocked(true)).catch(() => {});
    } else {
      setAudioUnlocked(true);
    }
    return ctxRef.current;
  }, []);

  const playPulse = useCallback(() => {
    if (mutedRef.current) return;
    const ctx = ctxRef.current;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.linearRampToValueAtTime(1240, now + 0.18);
    osc.frequency.linearRampToValueAtTime(760, now + 0.36);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.42);
  }, []);

  const stopSiren = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (activeAlert && !muted && audioUnlocked) {
      if (intervalRef.current === null) {
        playPulse();
        intervalRef.current = window.setInterval(playPulse, 750);
      }
    } else {
      stopSiren();
    }
    return () => stopSiren();
  }, [activeAlert, muted, audioUnlocked, playPulse, stopSiren]);

  useEffect(() => {
    return () => {
      stopSiren();
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => {});
      }
    };
  }, [stopSiren]);

  const toggleMute = useCallback(() => {
    ensureContext();
    setMuted((prev) => !prev);
  }, [ensureContext]);

  const unlockAudio = useCallback(() => {
    ensureContext();
  }, [ensureContext]);

  return { muted, audioUnlocked, toggleMute, unlockAudio };
}
