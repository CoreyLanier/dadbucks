import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  CloudUpload,
  Download,
  Lock,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
  WifiOff,
  X
} from 'lucide-react';
import { formatRelativeTime } from '../../engine/normalize';
import { useEscapeKey } from '../../utils/useEscapeKey';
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
  onSwitchKiosk?: () => void;
  kioskReturnLabel?: string;
  pendingQueueCount?: number;
  onSyncQueueNow?: () => Promise<void>;
  onListQueue?: () => Promise<
    Array<{ id: string; createdAt: number; summary: string; lastError?: string }>
  >;
  onDiscardQueueItem?: (id: string) => Promise<void>;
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
  onSwitchKiosk,
  kioskReturnLabel,
  pendingQueueCount = 0,
  onSyncQueueNow,
  onListQueue,
  onDiscardQueueItem,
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
  const [dismissIosHint, setDismissIosHint] = useState(false);
  const [queueModalOpen, setQueueModalOpen] = useState(false);
  const [queueItems, setQueueItems] = useState<
    Array<{ id: string; createdAt: number; summary: string; lastError?: string }>
  >([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  useEscapeKey(() => setQueueModalOpen(false), queueModalOpen);

  const isIosSafari =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

  const openQueueModal = async () => {
    setQueueModalOpen(true);
    if (onListQueue) {
      setQueueItems(await onListQueue());
    }
  };

  const handleSyncQueue = async () => {
    if (!onSyncQueueNow) return;
    setSyncingQueue(true);
    try {
      await onSyncQueueNow();
      if (onListQueue) {
        setQueueItems(await onListQueue());
      }
    } finally {
      setSyncingQueue(false);
    }
  };

  const handleDiscardQueue = async (id: string) => {
    if (!onDiscardQueueItem) return;
    await onDiscardQueueItem(id);
    if (onListQueue) {
      setQueueItems(await onListQueue());
    }
  };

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
    <div
      className="app-scaffold"
      data-role={session.role}
      data-kid-ui={activeKid?.uiMode === 'junior' ? 'junior' : 'standard'}
    >
      <nav className="app-nav" aria-label="Main navigation">
        <div className="nav-brand">
          <div className="topbar-logo">{activeKid ? activeKid.avatar : settings.roomIcon}</div>
          <div style={{ minWidth: 0 }}>
            <div className="nav-brand-title">Dadbucks</div>
            <div className="nav-brand-sub">
              {activeKid ? activeKid.name : settings.familyName}
            </div>
          </div>
        </div>
        <div className="nav-items">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onTabChange(item.id)}
              >
                <span className="nav-indicator">
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="nav-badge" aria-label={`${item.badge} pending`}>
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="nav-label">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="app-body">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="topbar-brand">
              <div className="topbar-logo topbar-logo-mobile">
                {activeKid ? activeKid.avatar : settings.roomIcon}
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="topbar-title">
                  {activeKid ? `${activeKid.name}’s Dadbucks` : settings.familyName}
                </div>
                <div className="topbar-status">
                  <span className={`status-dot ${syncStatus}`} aria-hidden="true" />
                  <span>{statusLabel}</span>
                </div>
              </div>
            </div>
            <div className="topbar-actions">
              {pendingQueueCount > 0 && onListQueue && (
                <button
                  type="button"
                  className="btn btn-sm btn-gold"
                  onClick={openQueueModal}
                  title="View queued offline changes"
                >
                  <CloudUpload size={14} aria-hidden="true" /> {pendingQueueCount} queued
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={onToggleTheme}
                title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              >
                {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={onOpenNotifications}
                title="Notifications"
                aria-label={
                  unreadAlertCount > 0
                    ? `Open notifications (${unreadAlertCount} unread)`
                    : 'Open notifications'
                }
              >
                <Bell size={20} />
                {unreadAlertCount > 0 && (
                  <span className="badge-dot">{unreadAlertCount > 99 ? '99+' : unreadAlertCount}</span>
                )}
              </button>
              {session.role === 'parent' && onOpenSettings && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onOpenSettings}
                  title="Room Settings"
                  aria-label="Open room settings"
                >
                  <Settings size={20} />
                </button>
              )}
              {onSwitchKiosk && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onSwitchKiosk}
                  title={kioskReturnLabel || 'Switch Kid'}
                >
                  {kioskReturnLabel || 'Switch'}
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={onLock}
                title="Lock / Sign Out"
                aria-label="Lock room"
              >
                <Lock size={20} />
              </button>
            </div>
          </div>
        </header>

        <main className="app-content">
          {session.mode === 'demo' && onDemoSwitchRole && (
            <div className="demo-bar" aria-label="Demo mode role switcher">
              <span className="demo-badge">DEMO</span>
              <div className="demo-bar-chips">
                <button
                  type="button"
                  className={`demo-chip ${session.role === 'parent' ? 'active' : ''}`}
                  aria-pressed={session.role === 'parent'}
                  onClick={() => onDemoSwitchRole('parent')}
                >
                  Parent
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
                      aria-pressed={isSelected}
                      onClick={() => onDemoSwitchRole('kid', kidId)}
                    >
                      <span aria-hidden="true">{k.avatar}</span> {k.name}
                    </button>
                  );
                })}
                {onDemoReset && (
                  <button
                    type="button"
                    className="demo-chip demo-chip-reset"
                    onClick={onDemoReset}
                    title="Reset demo data"
                    aria-label="Reset demo data"
                  >
                    <RotateCcw size={13} aria-hidden="true" /> Reset
                  </button>
                )}
              </div>
            </div>
          )}

          {!online && (
            <div className="banner banner-danger" role="alert">
              <span className="flex items-center gap-2">
                <WifiOff size={18} aria-hidden="true" /> Offline Mode — changes will sync when reconnected.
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
                  <Download size={16} aria-hidden="true" /> Install
                </button>
                <button
                  type="button"
                  className="banner-close"
                  onClick={() => setDismissInstall(true)}
                  aria-label="Dismiss install banner"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          )}

          {!installPrompt && isIosSafari && !isStandalone && !dismissIosHint && (
            <div className="banner banner-blue">
              <span className="text-sm">
                <strong>Install Dadbucks:</strong> tap <strong>Share</strong> →{' '}
                <strong>Add to Home Screen</strong> for full-screen &amp; offline access.
              </span>
              <button
                type="button"
                className="banner-close"
                onClick={() => setDismissIosHint(true)}
                aria-label="Dismiss iOS install hint"
              >
                <X size={18} />
              </button>
            </div>
          )}

          {settings.streakPauseActive && (
            <div className="banner banner-blue" role="status">
              <span>
                🏖️ <strong>Family Streak Pause</strong>
                {settings.streakPauseReason ? ` (${settings.streakPauseReason})` : ''} — streaks are
                safely protected!
              </span>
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
                <X size={18} />
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      {queueModalOpen && (
        <div className="modal-backdrop" onClick={() => setQueueModalOpen(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Offline sync queue"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <CloudUpload size={18} aria-hidden="true" /> Offline Sync Queue
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setQueueModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              {queueItems.length === 0 ? (
                <div className="empty-state">All changes are synced!</div>
              ) : (
                queueItems.map((item) => (
                  <div key={item.id} className="list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row-title text-sm">{item.summary}</div>
                      <div className="row-meta">Queued {formatRelativeTime(item.createdAt)}</div>
                      {item.lastError && (
                        <div className="text-xs mt-1" style={{ color: 'var(--danger)' }}>
                          Conflict / Error: {item.lastError}
                        </div>
                      )}
                    </div>
                    {onDiscardQueueItem && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => handleDiscardQueue(item.id)}
                      >
                        <Trash2 size={13} aria-hidden="true" /> Discard
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setQueueModalOpen(false)}>
                Close
              </button>
              {onSyncQueueNow && queueItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={syncingQueue}
                  onClick={handleSyncQueue}
                >
                  {syncingQueue ? 'Syncing...' : 'Sync Now'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
