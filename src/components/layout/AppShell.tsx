import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  Download,
  Lock,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  WifiOff,
  X
} from 'lucide-react';
import type { SyncStatus } from '../../services/dataAdapter';
import type { RoomData, SessionState } from '../../types/dadbucks';

export interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppShellProps {
  data: RoomData;
  session: SessionState;
  syncStatus: SyncStatus;
  syncMessage?: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  unreadAlertCount: number;
  onOpenNotifications: () => void;
  onOpenSettings?: () => void;
  onLock: () => void;
  navItems: NavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  onDemoSwitchRole?: (role: 'parent' | 'kid', kidId?: string) => void;
  onDemoReset?: () => void;
  children: ReactNode;
}

export function AppShell({
  data,
  session,
  syncStatus,
  syncMessage,
  theme,
  onToggleTheme,
  unreadAlertCount,
  onOpenNotifications,
  onOpenSettings,
  onLock,
  navItems,
  activeTab,
  onTabChange,
  onDemoSwitchRole,
  onDemoReset,
  children
}: AppShellProps) {
  const [dismissedBanner, setDismissedBanner] = useState('');
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissInstall, setDismissInstall] = useState(false);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onBip = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBip);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBip);
    };
  }, []);

  const { settings } = data;
  const activeKid = session.role === 'kid' && session.kidId ? data.kids[session.kidId] : null;
  const statusLabel =
    syncStatus === 'demo'
      ? 'Interactive Demo'
      : syncStatus === 'live'
        ? `Live · ${session.roomId}`
        : syncStatus === 'syncing'
          ? 'Syncing...'
          : syncStatus === 'offline'
            ? 'Offline Mode'
            : syncMessage || 'Sync Issue';

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <div className="topbar-logo">{activeKid ? activeKid.avatar : settings.roomIcon}</div>
          <div style={{ minWidth: 0 }}>
            <div className="topbar-title">
              {activeKid ? `${activeKid.name}’s Dadbucks` : settings.familyName}
            </div>
            <div className="topbar-status">
              <span className={`status-dot ${syncStatus}`} />
              <span>{statusLabel}</span>
            </div>
          </div>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenNotifications}
            title="Notifications"
            aria-label="Open notifications"
          >
            <Bell size={16} />
            {unreadAlertCount > 0 && <span className="badge-dot">{unreadAlertCount}</span>}
          </button>
          {session.role === 'parent' && onOpenSettings && (
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSettings}
              title="Room Settings"
              aria-label="Open room settings"
            >
              <Settings size={16} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onLock}
            title="Lock / Sign Out"
            aria-label="Lock room"
          >
            <Lock size={16} />
          </button>
        </div>
      </header>

      {session.mode === 'demo' && onDemoSwitchRole && (
        <div className="demo-bar">
          <span className="demo-bar-label">🧪 Demo Switcher</span>
          <div className="demo-bar-chips">
            <button
              type="button"
              className={`demo-chip ${session.role === 'parent' ? 'active' : ''}`}
              onClick={() => onDemoSwitchRole('parent')}
            >
              👑 Parent
            </button>
            {data.kidOrder.map((kidId) => {
              const k = data.kids[kidId];
              if (!k) return null;
              const isSelected = session.role === 'kid' && session.kidId === kidId;
              return (
                <button
                  key={kidId}
                  type="button"
                  className={`demo-chip ${isSelected ? 'active' : ''}`}
                  onClick={() => onDemoSwitchRole('kid', kidId)}
                >
                  {k.avatar} {k.name}
                </button>
              );
            })}
            {onDemoReset && (
              <button
                type="button"
                className="demo-chip"
                onClick={onDemoReset}
                title="Reset demo data"
              >
                <RotateCcw size={12} style={{ verticalAlign: 'middle' }} /> Reset
              </button>
            )}
          </div>
        </div>
      )}

      {!online && (
        <div className="banner banner-danger">
          <span className="flex items-center gap-2">
            <WifiOff size={16} /> Offline Mode — changes will sync when reconnected.
          </span>
        </div>
      )}

      {installPrompt && !dismissInstall && (
        <div className="banner banner-blue">
          <span className="text-sm">
            <strong>Install Dadbucks</strong> for quick Home Screen access &amp; offline support.
          </span>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={handleInstall}>
              <Download size={14} /> Install
            </button>
            <button
              type="button"
              className="banner-close"
              onClick={() => setDismissInstall(true)}
              aria-label="Dismiss install banner"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {settings.bannerText && dismissedBanner !== settings.bannerText && (
        <div className={`banner banner-${settings.bannerStyle || 'emerald'}`}>
          <span>
            {settings.bannerIcon} {settings.bannerText}
          </span>
          <button
            type="button"
            className="banner-close"
            onClick={() => setDismissedBanner(settings.bannerText)}
            aria-label="Dismiss banner"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <nav className="nav-tabs" aria-label="Main navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-tab ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onTabChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="badge-dot">{item.badge}</span>
            )}
          </button>
        ))}
      </nav>

      <main>{children}</main>
    </div>
  );
}
