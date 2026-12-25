import { Bell, BellOff, Menu, Settings, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NAV_ITEMS } from './Sidebar';

export function Topbar() {
  const {
    activePage,
    setActivePage,
    setMobileNavOpen,
    setSettingsOpen,
    muted,
    toggleMute,
    notificationPermission,
    requestNotificationPermission,
  } = useApp();

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0F1115]/95">
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: Brand */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="lg:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#16181D] text-[#F4F4F5] transition-colors hover:border-white/20 hover:bg-white/[0.04]"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setActivePage('overview')}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center min-[460px]:justify-start gap-2.5 rounded-md px-1 text-left transition-opacity hover:opacity-90"
            aria-label="Cylinder Guard home"
          >
            <img src="/logo.svg" alt="Cylinder Guard" className="h-7 w-7 shrink-0" />
            <span className="hidden min-[460px]:inline text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5] whitespace-nowrap truncate">
              CYLINDER GUARD
            </span>
          </button>
        </div>

        {/* Center: Clean Horizontal Nav on Laptops / Desktops */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center rounded-md px-3 text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/[0.08] text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#F4F4F5]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Minimal Accessible Icon Controls (44x44px tap areas) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void requestNotificationPermission()}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-md border transition-colors ${
              notificationPermission === 'granted'
                ? 'border-[#38BDF8]/40 bg-[#38BDF8]/[0.08] text-[#38BDF8]'
                : 'border-white/[0.08] text-[#A1A1AA] hover:border-white/20 hover:bg-white/[0.04] hover:text-[#F4F4F5]'
            }`}
            aria-label={
              notificationPermission === 'granted'
                ? 'Browser notifications enabled'
                : 'Enable browser notifications'
            }
            title={
              notificationPermission === 'granted'
                ? 'Browser alerts enabled'
                : 'Enable browser safety alerts'
            }
          >
            {notificationPermission === 'granted' ? (
              <Bell className="h-4 w-4" />
            ) : (
              <BellOff className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-md border transition-colors ${
              muted
                ? 'border-[#F59E0B]/40 bg-[#F59E0B]/[0.08] text-[#F59E0B]'
                : 'border-white/[0.08] text-[#A1A1AA] hover:border-white/20 hover:bg-white/[0.04] hover:text-[#F4F4F5]'
            }`}
            aria-label={muted ? 'Unmute browser alarm siren' : 'Mute browser alarm siren'}
            title={muted ? 'Browser siren muted' : 'Browser siren armed'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-white/[0.08] text-[#A1A1AA] transition-colors hover:border-white/20 hover:bg-white/[0.04] hover:text-[#F4F4F5]"
            aria-label="Open settings drawer"
            title="Configuration settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
