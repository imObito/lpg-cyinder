import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  Cpu,
  History,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { PageId } from '../types/telemetry';

export interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Live Monitoring', icon: Activity },
  { id: 'control', label: 'Control Center', icon: ShieldAlert },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'events', label: 'Event History', icon: History },
  { id: 'devices', label: 'Device Management', icon: Cpu },
];

/**
 * Accessible slide-over navigation drawer for phones and narrow viewports.
 * Laptop/desktop displays use the centered horizontal navigation inside Topbar.
 */
export function Sidebar() {
  const {
    activePage,
    setActivePage,
    setSettingsOpen,
    mobileNavOpen,
    setMobileNavOpen,
    telemetry,
    wsConnected,
  } = useApp();

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, setMobileNavOpen]);

  const handleNav = (id: PageId) => {
    setActivePage(id);
    setMobileNavOpen(false);
  };

  const masterOnline = Boolean(telemetry?.master.online);
  const slaveOnline = Boolean(telemetry?.slave.online);

  return (
    <AnimatePresence>
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-black/70"
            aria-label="Close navigation overlay"
            onClick={() => setMobileNavOpen(false)}
          />

          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-y-0 left-0 z-10 flex w-[280px] max-w-[84vw] flex-col border-r border-white/[0.08] bg-[#0F1115]"
          >
            {/* Header */}
            <div className="flex h-16 items-center justify-between border-b border-white/[0.08] px-4">
              <button
                type="button"
                onClick={() => handleNav('overview')}
                className="flex min-h-[44px] items-center gap-3 rounded-md px-1 text-left transition-opacity hover:opacity-90"
              >
                <img src="/logo.svg" alt="Cylinder Guard" className="h-7 w-7 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold leading-none tracking-[-0.02em] text-[#F4F4F5] whitespace-nowrap">
                    CYLINDER GUARD
                  </div>
                  <div className="mt-1 text-[11px] leading-none text-[#71717A] whitespace-nowrap">
                    Smart LPG Safety
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[#A1A1AA] transition-colors hover:bg-white/[0.05] hover:text-[#F4F4F5]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Links */}
            <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white/[0.08] text-[#F4F4F5]'
                        : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[#38BDF8]' : 'text-[#71717A]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="mt-4 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-[#A1A1AA] transition-colors hover:bg-white/[0.04] hover:text-[#F4F4F5] whitespace-nowrap"
                >
                  <Settings className="h-4 w-4 shrink-0 text-[#71717A]" />
                  <span>Settings</span>
                </button>
              </div>
            </nav>

            {/* Footer Connectivity */}
            <div className="space-y-2.5 border-t border-white/[0.08] px-5 py-5 text-xs">
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span>Master TX</span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#F4F4F5]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${masterOnline ? 'bg-[#22C55E]' : 'bg-[#EF4444]'}`}
                    aria-hidden="true"
                  />
                  {masterOnline ? (telemetry?.mode === 'demo' ? 'Demo' : 'Online') : 'Offline'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span>Slave RX</span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#F4F4F5]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${slaveOnline ? 'bg-[#22C55E]' : 'bg-[#EF4444]'}`}
                    aria-hidden="true"
                  />
                  {slaveOnline ? (telemetry?.mode === 'demo' ? 'Demo' : 'Online') : 'Offline'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span>Stream</span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#F4F4F5]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-[#38BDF8]' : 'bg-[#F59E0B]'}`}
                    aria-hidden="true"
                  />
                  {wsConnected ? 'Live' : 'Retry'}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px] text-[#71717A]">
                <span>Cylinder Guard</span>
                <span className="font-mono tabular-nums">v1.0.0</span>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
