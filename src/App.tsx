import { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { SettingsDrawer } from './components/SettingsDrawer';
import { NotificationToast } from './components/NotificationToast';
import { Overview } from './pages/Overview';
import { Monitoring } from './pages/Monitoring';
import { ControlCenter } from './pages/ControlCenter';
import { Analytics } from './pages/Analytics';
import { EventHistory } from './pages/EventHistory';
import { DeviceManagement } from './pages/DeviceManagement';
import type { PageId } from './types/telemetry';

const PAGE_TITLES: Record<PageId, string> = {
  overview: 'Overview',
  monitoring: 'Live Monitoring',
  control: 'Control Center',
  analytics: 'Analytics',
  events: 'Event History',
  devices: 'Device Management',
};

function DashboardShell() {
  const { activePage, loading, error, telemetry, settings, wsConnected } = useApp();
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(
        new Date().toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const isDemo = settings.mode === 'demo';
  const masterOnline = Boolean(telemetry?.master.online);
  const slaveOnline = Boolean(telemetry?.slave.online);

  const renderPage = () => {
    switch (activePage) {
      case 'monitoring':
        return <Monitoring />;
      case 'control':
        return <ControlCenter />;
      case 'analytics':
        return <Analytics />;
      case 'events':
        return <EventHistory />;
      case 'devices':
        return <DeviceManagement />;
      default:
        return <Overview />;
    }
  };

  return (
    <div className="min-h-screen bg-[#0F1115] text-[#F4F4F5] flex flex-col">
      <Topbar />
      <Sidebar />

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10 lg:pt-12 pb-12 sm:pb-16 lg:pb-20">
        {/* Clean Page Header & Quiet Status Metadata */}
        <div className="mb-6 sm:mb-8 pb-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#71717A]">
              Smart LPG Safety
            </p>
            <h1 className="mt-1 font-semibold tracking-[-0.02em] text-[#F4F4F5]">
              {PAGE_TITLES[activePage]}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#A1A1AA]">
            <span
              className="font-medium text-[#F4F4F5] whitespace-nowrap"
              title={
                isDemo
                  ? 'Simulated telemetry — isolated from physical hardware'
                  : 'Connected to ESP32 LAN gateway'
              }
            >
              {isDemo ? 'Demo Mode' : 'Live Hardware'}
            </span>
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <span
              className="inline-flex items-center gap-1.5 whitespace-nowrap"
              title={
                masterOnline
                  ? `Master TX online (${telemetry?.master.ip}:${telemetry?.master.port})`
                  : 'Master TX offline'
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${masterOnline ? 'bg-[#22C55E]' : 'bg-[#EF4444]'}`}
                aria-hidden="true"
              />
              TX
            </span>
            <span
              className="inline-flex items-center gap-1.5 whitespace-nowrap"
              title={
                slaveOnline
                  ? `Slave RX online (${telemetry?.slave.ip}:${telemetry?.slave.port})`
                  : 'Slave RX offline'
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${slaveOnline ? 'bg-[#22C55E]' : 'bg-[#EF4444]'}`}
                aria-hidden="true"
              />
              RX
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-[#38BDF8]' : 'bg-[#F59E0B]'}`}
                aria-hidden="true"
              />
              {wsConnected ? 'Live' : 'Retry'}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#52525B]">·</span>
            <span className="font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
              {clock}
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/[0.06] px-4 py-3 text-sm text-[#FCA5A5]"
          >
            Gateway connection warning: {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="glass-panel rounded-lg p-5 sm:p-6 h-36 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {renderPage()}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      <SettingsDrawer />
      <NotificationToast />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <DashboardShell />
      </AppProvider>
    </MotionConfig>
  );
}
