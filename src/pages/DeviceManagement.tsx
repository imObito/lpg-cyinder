import { useState } from 'react';
import { Check, Copy, Download, Loader2, Wifi } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';
import type { TestConnectionResult } from '../types/telemetry';

const MASTER_PINS = [
  { component: 'MQ-6 Gas Sensor', gpio: 'GPIO 34', role: 'Analog input (0–4095 ADC)' },
  { component: 'DHT11 Sensor', gpio: 'GPIO 4', role: 'Temperature (°C) & Humidity (%)' },
  { component: 'HX711 DT', gpio: 'GPIO 18', role: 'Load cell serial data' },
  { component: 'HX711 SCK', gpio: 'GPIO 19', role: 'Load cell clock' },
  { component: 'BMP280', gpio: 'Disabled', role: 'Unavailable (AVG/NOMINAL fallback)' },
];

const SLAVE_PINS = [
  { component: 'Relay Output', gpio: 'GPIO 5', role: 'HIGH = Tripped · LOW = Safe' },
  { component: 'Active-LOW Buzzer', gpio: 'GPIO 25', role: 'LOW = ON · HIGH = OFF' },
  { component: 'Red LED', gpio: 'GPIO 13', role: 'Tripped latch indicator' },
  { component: 'Yellow LED', gpio: 'GPIO 12', role: 'Gas alert active indicator' },
  { component: 'Blue LED', gpio: 'GPIO 14', role: 'System safe indicator' },
  { component: 'Manual Trip Button', gpio: 'GPIO 22', role: 'INPUT_PULLUP to GND (offline safe)' },
  { component: 'Manual Reset Button', gpio: 'GPIO 23', role: 'INPUT_PULLUP to GND (offline safe)' },
  { component: 'L298N IN1 / IN2 / ENA', gpio: '26 / 27 / 33', role: 'Motorized valve driver (1500 ms default)' },
];

export function DeviceManagement() {
  const { telemetry, settings, setSettingsOpen, pushToast } = useApp();
  const [testing, setTesting] = useState<'master' | 'slave' | null>(null);
  const [results, setResults] = useState<Record<string, TestConnectionResult | null>>({
    master: null,
    slave: null,
  });
  const [copied, setCopied] = useState<string | null>(null);

  const runTest = async (target: 'master' | 'slave') => {
    setTesting(target);
    try {
      const res = target === 'master' ? await api.testMaster() : await api.testSlave();
      setResults((prev) => ({ ...prev, [target]: res }));
    } catch (err) {
      pushToast('Test failed', err instanceof Error ? err.message : 'Unable to test device.', 'critical');
    } finally {
      setTesting(null);
    }
  };

  const copyFirmware = async (target: 'tx' | 'rx') => {
    try {
      const res = await api.getFirmware(target);
      await navigator.clipboard.writeText(res.content);
      setCopied(target);
      pushToast('Firmware copied', `${res.filename} copied to clipboard.`, 'info');
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      pushToast('Copy failed', 'Unable to read firmware source.', 'warning');
    }
  };

  const devices = [
    {
      key: 'master' as const,
      title: 'Master ESP32 (tx.ino)',
      subtitle: 'Sensor acquisition & telemetry HTTP server',
      status: telemetry?.master,
      pins: MASTER_PINS,
      firmware: 'tx' as const,
      filename: 'tx.ino',
    },
    {
      key: 'slave' as const,
      title: 'Slave ESP32 (rx.ino)',
      subtitle: 'Safety latch, buzzer, relay, LEDs & L298N valve',
      status: telemetry?.slave,
      pins: SLAVE_PINS,
      firmware: 'rx' as const,
      filename: 'rx.ino',
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-[#A1A1AA] max-w-[65ch]">
          Operating in{' '}
          <span className="font-medium text-[#F4F4F5]">
            {settings.mode === 'demo' ? 'Demo / Simulation Mode' : 'Live Hardware Mode'}
          </span>
          . All pin assignments match your physical ESP32 wiring.
        </p>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-md border border-white/[0.1] bg-[#16181D] text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.05] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Edit IPs &amp; Ports
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-stretch">
        {devices.map((dev) => {
          const online = Boolean(dev.status?.online);
          const testRes = results[dev.key];
          return (
            <div key={dev.key} className="glass-panel rounded-lg p-4 sm:p-6 lg:p-8 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                      {dev.title}
                    </h2>
                    <p className="text-xs text-[#71717A] mt-1">{dev.subtitle}</p>
                  </div>
                  <span
                    className={`font-mono text-xs font-medium whitespace-nowrap shrink-0 ${
                      online ? 'text-[#22C55E]' : 'text-[#EF4444]'
                    }`}
                  >
                    {online ? (settings.mode === 'demo' ? 'DEMO' : 'ONLINE') : 'OFFLINE'}
                  </span>
                </div>

                {/* Device Metadata */}
                <dl className="mt-6 grid grid-cols-2 gap-4 text-xs border-y border-white/[0.08] py-4">
                  <div className="min-w-0">
                    <dt className="text-[#71717A]">Endpoint</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#F4F4F5] truncate">
                      {dev.status?.ip ?? '—'}:{dev.status?.port ?? 80}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#71717A]">Latency</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#F4F4F5]">
                      {dev.status?.latencyMs != null ? `${dev.status.latencyMs} ms` : '—'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[#71717A]">Last Communication</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#A1A1AA]">
                      {formatDateTime(dev.status?.lastSeen)}
                    </dd>
                  </div>
                </dl>

                {/* Pinout Table */}
                <div className="mt-5">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-3">
                    GPIO Pin Assignments
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <tbody className="divide-y divide-white/[0.06]">
                        {dev.pins.map((p) => (
                          <tr key={p.component}>
                            <td className="py-2.5 pr-3 font-medium text-[#F4F4F5] whitespace-nowrap">
                              {p.component}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[#A1A1AA] whitespace-nowrap">
                              {p.gpio}
                            </td>
                            <td className="py-2.5 pl-3 text-[#71717A] min-w-[160px]">{p.role}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                {testRes && (
                  <div
                    className={`rounded-md border p-3 text-xs ${
                      testRes.ok
                        ? 'border-[#22C55E]/30 bg-[#22C55E]/[0.06] text-[#86EFAC]'
                        : 'border-[#EF4444]/30 bg-[#EF4444]/[0.06] text-[#FCA5A5]'
                    }`}
                  >
                    {testRes.message}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={testing !== null}
                    onClick={() => void runTest(dev.key)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#38BDF8] text-[#0F1115] text-xs font-semibold hover:bg-[#7DD3FC] transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {testing === dev.key ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wifi className="h-3.5 w-3.5" />
                    )}
                    Test Link
                  </button>

                  <a
                    href={`/api/firmware/${dev.firmware}?download=1`}
                    download={dev.filename}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-white/[0.08] bg-transparent text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.04] transition-colors whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5 text-[#A1A1AA]" />
                    Download {dev.filename}
                  </a>

                  <button
                    type="button"
                    onClick={() => void copyFirmware(dev.firmware)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-white/[0.08] bg-transparent text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] transition-colors whitespace-nowrap"
                  >
                    {copied === dev.firmware ? (
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied === dev.firmware ? 'Copied' : 'Copy Code'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
