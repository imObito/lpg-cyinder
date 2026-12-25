import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  Wifi,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, setSessionApiKey } from '../services/api';
import { DEFAULT_SETTINGS, type AppSettings, type TestConnectionResult } from '../types/telemetry';
import { validateLanIpv4 } from '../utils/safety';

export function SettingsDrawer() {
  const {
    settingsOpen,
    setSettingsOpen,
    settings,
    updateSettings,
    triggerSimulatedLeak,
    resetDemoState,
  } = useApp();

  const [draft, setDraft] = useState<AppSettings>(settings);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<'master' | 'slave' | null>(null);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);
  const [sessionKeyInput, setSessionKeyInput] = useState('');

  useEffect(() => {
    if (settingsOpen) {
      setDraft(settings);
      setFormError(null);
      setTestResult(null);
    }
  }, [settingsOpen, settings]);

  const setField = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    const mIp = validateLanIpv4(draft.masterIp);
    if (!mIp.valid) {
      setFormError(`Master TX IP: ${mIp.error}`);
      return;
    }
    const sIp = validateLanIpv4(draft.slaveIp);
    if (!sIp.valid) {
      setFormError(`Slave RX IP: ${sIp.error}`);
      return;
    }
    if (draft.fullCylinderWeightG <= draft.emptyCylinderWeightG) {
      setFormError('Full cylinder weight must be greater than empty cylinder weight.');
      return;
    }
    if (draft.gasWarningThreshold >= draft.gasThreshold) {
      setFormError('Warning threshold must be lower than gas alert threshold.');
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const ok = await updateSettings({
        ...draft,
        masterIp: mIp.normalized,
        slaveIp: sIp.normalized,
      });
      if (sessionKeyInput.trim()) {
        setSessionApiKey(sessionKeyInput.trim());
      }
      if (ok) setSettingsOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const runTest = async (target: 'master' | 'slave') => {
    setTesting(target);
    setTestResult(null);
    try {
      const res = target === 'master' ? await api.testMaster() : await api.testSlave();
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        device: target === 'master' ? 'Master TX' : 'Slave RX',
        ip: target === 'master' ? draft.masterIp : draft.slaveIp,
        port: target === 'master' ? draft.masterPort : draft.slavePort,
        latencyMs: null,
        message: err instanceof Error ? err.message : 'Test request failed',
      });
    } finally {
      setTesting(null);
    }
  };

  return (
    <AnimatePresence>
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="System settings"
        >
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSettingsOpen(false)}
            className="fixed inset-0 bg-black/70"
            aria-label="Close settings drawer"
          />

          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-white/[0.08] bg-[#0F1115]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 sm:py-5 border-b border-white/[0.08]">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                  System Settings
                </h2>
                <p className="text-xs text-[#71717A] mt-0.5 truncate">
                  Zero-code configuration · Persisted to backend config.json
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] rounded-md hover:bg-white/[0.05] transition-colors"
                aria-label="Close settings"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
              {formError && (
                <div className="rounded-md border border-[#EF4444]/35 bg-[#EF4444]/[0.06] p-3 text-xs text-[#FCA5A5] flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#EF4444]" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Operating Mode */}
              <section className="space-y-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  Operating Mode
                </h3>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#16181D] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setField('mode', 'demo')}
                    className={`min-h-[44px] py-2 px-3 rounded-sm text-xs font-medium transition-colors whitespace-nowrap ${
                      draft.mode === 'demo'
                        ? 'bg-[#F4F4F5] text-[#0F1115]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    Demo / Simulation
                  </button>
                  <button
                    type="button"
                    onClick={() => setField('mode', 'hardware')}
                    className={`min-h-[44px] py-2 px-3 rounded-sm text-xs font-medium transition-colors whitespace-nowrap ${
                      draft.mode === 'hardware'
                        ? 'bg-[#38BDF8] text-[#0F1115]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    Live Hardware
                  </button>
                </div>

                {draft.mode === 'demo' && (
                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void triggerSimulatedLeak()}
                      className="min-h-[44px] py-2.5 px-3 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/[0.08] text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/[0.14] transition-colors whitespace-nowrap"
                    >
                      Simulate Gas Leak
                    </button>
                    <button
                      type="button"
                      onClick={() => void resetDemoState()}
                      className="min-h-[44px] py-2.5 px-3 rounded-md border border-white/[0.08] bg-[#16181D] text-xs font-medium text-[#D4D4D8] hover:bg-white/[0.05] transition-colors whitespace-nowrap"
                    >
                      Reset Demo State
                    </button>
                  </div>
                )}
              </section>

              {/* Network Settings */}
              <section className="space-y-4 pt-6 border-t border-white/[0.08]">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  Network &amp; Polling
                </h3>
                <div className="grid grid-cols-3 gap-3">
                  <label className="col-span-2 block">
                    <span className="text-xs text-[#A1A1AA]">Master TX IP</span>
                    <input
                      type="text"
                      value={draft.masterIp}
                      onChange={(e) => setField('masterIp', e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Port</span>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={draft.masterPort}
                      onChange={(e) => setField('masterPort', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>

                  <label className="col-span-2 block">
                    <span className="text-xs text-[#A1A1AA]">Slave RX IP</span>
                    <input
                      type="text"
                      value={draft.slaveIp}
                      onChange={(e) => setField('slaveIp', e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Port</span>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={draft.slavePort}
                      onChange={(e) => setField('slavePort', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Poll Interval (ms)</span>
                    <input
                      type="number"
                      min={500}
                      max={30000}
                      step={250}
                      value={draft.pollIntervalMs}
                      onChange={(e) => setField('pollIntervalMs', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Timeout (ms)</span>
                    <input
                      type="number"
                      min={500}
                      max={10000}
                      step={250}
                      value={draft.connectionTimeoutMs}
                      onChange={(e) => setField('connectionTimeoutMs', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={testing !== null}
                    onClick={() => void runTest('master')}
                    className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-md border border-white/[0.08] bg-[#16181D] text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F5] hover:bg-white/[0.05] transition-colors disabled:opacity-50"
                  >
                    {testing === 'master' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5 text-[#A1A1AA]" />}
                    Test Master
                  </button>
                  <button
                    type="button"
                    disabled={testing !== null}
                    onClick={() => void runTest('slave')}
                    className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-md border border-white/[0.08] bg-[#16181D] text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F5] hover:bg-white/[0.05] transition-colors disabled:opacity-50"
                  >
                    {testing === 'slave' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5 text-[#A1A1AA]" />}
                    Test Slave
                  </button>
                </div>

                {testResult && (
                  <div
                    className={`rounded-md border p-3 text-xs flex items-start gap-2 ${
                      testResult.ok
                        ? 'border-[#22C55E]/30 bg-[#22C55E]/[0.06] text-[#86EFAC]'
                        : 'border-[#EF4444]/30 bg-[#EF4444]/[0.06] text-[#FCA5A5]'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-semibold">{testResult.device}</span>
                      {testResult.latencyMs !== null && (
                        <span className="ml-1.5 font-mono">({testResult.latencyMs} ms)</span>
                      )}
                      <div className="mt-0.5 opacity-90">{testResult.message}</div>
                    </div>
                  </div>
                )}
              </section>

              {/* Sensor Settings */}
              <section className="space-y-4 pt-6 border-t border-white/[0.08]">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  Sensor Calibration &amp; Thresholds
                </h3>
                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Gas Alert Threshold (ADC)</span>
                    <input
                      type="number"
                      min={100}
                      max={4095}
                      value={draft.gasThreshold}
                      onChange={(e) => setField('gasThreshold', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Warning Threshold (ADC)</span>
                    <input
                      type="number"
                      min={50}
                      max={4000}
                      value={draft.gasWarningThreshold}
                      onChange={(e) => setField('gasWarningThreshold', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Full Cylinder Weight (g)</span>
                    <input
                      type="number"
                      min={1000}
                      max={100000}
                      value={draft.fullCylinderWeightG}
                      onChange={(e) => setField('fullCylinderWeightG', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Empty Cylinder Weight (g)</span>
                    <input
                      type="number"
                      min={0}
                      max={90000}
                      value={draft.emptyCylinderWeightG}
                      onChange={(e) => setField('emptyCylinderWeightG', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">HX711 Calibration Factor</span>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      step={0.5}
                      value={draft.loadCellCalibrationFactor}
                      onChange={(e) => setField('loadCellCalibrationFactor', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Pressure Unit</span>
                    <select
                      value={draft.pressureUnit}
                      onChange={(e) => setField('pressureUnit', e.target.value as AppSettings['pressureUnit'])}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    >
                      <option value="hPa">hPa</option>
                      <option value="kPa">kPa</option>
                      <option value="psi">psi</option>
                    </select>
                  </label>
                </div>

                {/* Pressure fallback */}
                <div className="rounded-md border border-white/[0.08] bg-[#16181D] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F4F4F5]">
                      BMP280 Fallback Pressure (AVG / NOMINAL)
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setField('pressureDisplayValue', 126)}
                        className={`min-h-[44px] min-w-[44px] px-2.5 rounded-sm text-xs font-mono transition-colors ${
                          draft.pressureDisplayValue === 126
                            ? 'bg-[#38BDF8] text-[#0F1115] font-semibold'
                            : 'bg-white/[0.06] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                      >
                        126
                      </button>
                      <button
                        type="button"
                        onClick={() => setField('pressureDisplayValue', 1013.2)}
                        className={`min-h-[44px] min-w-[44px] px-2.5 rounded-sm text-xs font-mono transition-colors ${
                          draft.pressureDisplayValue === 1013.2
                            ? 'bg-[#38BDF8] text-[#0F1115] font-semibold'
                            : 'bg-white/[0.06] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                      >
                        1013.2
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      step={0.1}
                      value={draft.pressureDisplayValue}
                      onChange={(e) => setField('pressureDisplayValue', Number(e.target.value))}
                      className="min-h-[44px] w-28 rounded-md border border-white/[0.08] bg-[#0F1115] px-2.5 py-1.5 text-base sm:text-xs font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                    <label className="inline-flex min-h-[44px] items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.pressureJitter}
                        onChange={(e) => setField('pressureJitter', e.target.checked)}
                        className="h-4 w-4 accent-[#38BDF8]"
                      />
                      Enable subtle ±0.2 jitter
                    </label>
                  </div>
                </div>
              </section>

              {/* Valve & Security */}
              <section className="space-y-4 pt-6 border-t border-white/[0.08]">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  Valve Motor &amp; Control Access
                </h3>
                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Valve Run Duration (ms)</span>
                    <input
                      type="number"
                      min={500}
                      max={10000}
                      step={100}
                      value={draft.valveRunMs}
                      onChange={(e) => setField('valveRunMs', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#A1A1AA]">Movement Timeout (ms)</span>
                    <input
                      type="number"
                      min={1000}
                      max={15000}
                      step={250}
                      value={draft.valveMoveTimeoutMs}
                      onChange={(e) => setField('valveMoveTimeoutMs', Number(e.target.value))}
                      className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs text-[#A1A1AA]">Optional Control API Key (X-API-Key, held in memory)</span>
                  <input
                    type="password"
                    value={sessionKeyInput}
                    onChange={(e) => setSessionKeyInput(e.target.value)}
                    placeholder="Leave blank for local LAN testing"
                    className="mt-1.5 min-h-[44px] w-full rounded-md border border-white/[0.08] bg-[#16181D] px-3 py-2 text-base sm:text-sm font-mono text-[#F4F4F5] placeholder-[#71717A] focus:border-[#38BDF8] transition-colors"
                  />
                </label>
              </section>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-4 border-t border-white/[0.08] bg-[#0F1115]">
              <button
                type="button"
                onClick={() => setDraft({ ...DEFAULT_SETTINGS })}
                className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore Defaults
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="inline-flex min-h-[44px] items-center px-4 py-2 rounded-md border border-white/[0.08] text-xs font-medium text-[#D4D4D8] hover:bg-white/[0.04] transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2 rounded-md bg-[#38BDF8] text-[#0F1115] text-xs font-semibold hover:bg-[#7DD3FC] transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Settings
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
