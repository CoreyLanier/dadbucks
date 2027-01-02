import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Gift,
  History,
  Home,
  LayoutDashboard,
  Trophy,
  Wallet
} from 'lucide-react';
import { AppShell, type NavItem } from './components/layout/AppShell';
import { KidChoresView } from './components/kid/KidChoresView';
import { KidHomeView } from './components/kid/KidHomeView';
import { ParentDashboard } from './components/parent/ParentDashboard';
import { useToast } from './context/ToastContext';
import { getChoresForKid } from './engine/chores';
import type { CreateRoomInput, RoomDataAdapter, SyncStatus } from './services/dataAdapter';
import { FirebaseRoomAdapter } from './services/firebaseAdapter';
import { DEMO_ROOM_ID, LocalDemoAdapter } from './services/localDemoAdapter';
import {
  loadLastReadAlertsAt,
  loadSession,
  saveLastReadAlertsAt,
  saveSession
} from './services/offlineStore';
import type {
  AlertEvent,
  CloudSnapshot,
  RoomData,
  SessionState
} from './types/dadbucks';
import { fireConfetti, showBrowserNotification } from './utils/celebrate';

const AuthGate = lazy(() =>
  import('./components/layout/AuthGate').then((m) => ({ default: m.AuthGate }))
);
const KioskOverlay = lazy(() =>
  import('./components/layout/KioskOverlay').then((m) => ({ default: m.KioskOverlay }))
);
const ParentChoresView = lazy(() =>
  import('./components/parent/ParentChoresView').then((m) => ({ default: m.ParentChoresView }))
);
const ParentRewardsView = lazy(() =>
  import('./components/parent/ParentRewardsView').then((m) => ({ default: m.ParentRewardsView }))
);
const KidRewardsView = lazy(() =>
  import('./components/kid/KidRewardsView').then((m) => ({ default: m.KidRewardsView }))
);
const ActivityLedgerView = lazy(() =>
  import('./components/shared/ActivityLedgerView').then((m) => ({
    default: m.ActivityLedgerView
  }))
);
const LeaderboardView = lazy(() =>
  import('./components/shared/LeaderboardView').then((m) => ({ default: m.LeaderboardView }))
);
const RoomSettingsModal = lazy(() =>
  import('./components/parent/RoomSettingsModal').then((m) => ({ default: m.RoomSettingsModal }))
);
const NotificationsModal = lazy(() =>
  import('./components/shared/NotificationsModal').then((m) => ({ default: m.NotificationsModal }))
);

const THEME_KEY = 'dadbucks_theme_v2';

interface M3AccentPalette {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
}

const ACCENT_M3_PALETTES: Record<string, { light: M3AccentPalette; dark: M3AccentPalette }> = {
  '#10b981': {
    light: {
      primary: '#065f46',
      onPrimary: '#ffffff',
      primaryContainer: '#cdeee0',
      onPrimaryContainer: '#022c20',
      secondaryContainer: '#d8ece3',
      onSecondaryContainer: '#0c2c21'
    },
    dark: {
      primary: '#6ee7b7',
      onPrimary: '#022c20',
      primaryContainer: '#064e3b',
      onPrimaryContainer: '#cdeee0',
      secondaryContainer: '#1b3b30',
      onSecondaryContainer: '#d8ece3'
    }
  },
  '#f59e0b': {
    light: {
      primary: '#8a4b00',
      onPrimary: '#ffffff',
      primaryContainer: '#ffddb8',
      onPrimaryContainer: '#2d1600',
      secondaryContainer: '#f6e1c6',
      onSecondaryContainer: '#261904'
    },
    dark: {
      primary: '#f7bc6c',
      onPrimary: '#472500',
      primaryContainer: '#663600',
      onPrimaryContainer: '#ffddb8',
      secondaryContainer: '#4f3a1f',
      onSecondaryContainer: '#f6e1c6'
    }
  },
  '#38bdf8': {
    light: {
      primary: '#005c8a',
      onPrimary: '#ffffff',
      primaryContainer: '#cde7ff',
      onPrimaryContainer: '#001e31',
      secondaryContainer: '#d1e5f5',
      onSecondaryContainer: '#0b2030'
    },
    dark: {
      primary: '#88cfff',
      onPrimary: '#00344f',
      primaryContainer: '#004b72',
      onPrimaryContainer: '#cde7ff',
      secondaryContainer: '#223b4d',
      onSecondaryContainer: '#d1e5f5'
    }
  },
  '#8b5cf6': {
    light: {
      primary: '#5b32b8',
      onPrimary: '#ffffff',
      primaryContainer: '#e9ddff',
      onPrimaryContainer: '#1f0060',
      secondaryContainer: '#e3dbf7',
      onSecondaryContainer: '#1c1530'
    },
    dark: {
      primary: '#cfbcff',
      onPrimary: '#35008f',
      primaryContainer: '#4b1ca5',
      onPrimaryContainer: '#e9ddff',
      secondaryContainer: '#3a3052',
      onSecondaryContainer: '#e3dbf7'
    }
  },
  '#f43f5e': {
    light: {
      primary: '#b31b3f',
      onPrimary: '#ffffff',
      primaryContainer: '#ffd9df',
      onPrimaryContainer: '#3f0011',
      secondaryContainer: '#f7d8de',
      onSecondaryContainer: '#2e1118'
    },
    dark: {
      primary: '#ffb2be',
      onPrimary: '#67001e',
      primaryContainer: '#8f0a2e',
      onPrimaryContainer: '#ffd9df',
      secondaryContainer: '#542a33',
      onSecondaryContainer: '#f7d8de'
    }
  },
  '#14b8a6': {
    light: {
      primary: '#00695c',
      onPrimary: '#ffffff',
      primaryContainer: '#b8f2e8',
      onPrimaryContainer: '#00201b',
      secondaryContainer: '#c7ebe4',
      onSecondaryContainer: '#06241f'
    },
    dark: {
      primary: '#6cd9cb',
      onPrimary: '#003730',
      primaryContainer: '#005046',
      onPrimaryContainer: '#b8f2e8',
      secondaryContainer: '#20423c',
      onSecondaryContainer: '#c7ebe4'
    }
  }
};

export function App() {
  const { showToast } = useToast();
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [session, setSession] = useState<SessionState | null>(() => loadSession());
  const [roomData, setRoomData] = useState<RoomData | null>(null);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [snapshots, setSnapshots] = useState<CloudSnapshot[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing');
  const [syncMessage, setSyncMessage] = useState<string | undefined>();
  const [activeTab, setActiveTab] = useState<string>('home');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifsOpen, setNotifsOpen] = useState(false);
  const [lastReadAlertsAt, setLastReadAlertsAt] = useState<number>(() =>
    session ? loadLastReadAlertsAt(session) : Date.now()
  );
  const [modalPrevReadAt, setModalPrevReadAt] = useState<number>(0);
  const seenAlertIds = useRef<Set<string>>(new Set());
  const sessionSubscribedAt = useRef<number>(Date.now());

  const demoAdapter = useMemo(() => new LocalDemoAdapter(), []);
  const firebaseAdapter = useMemo(() => new FirebaseRoomAdapter(), []);
  const adapter: RoomDataAdapter = session?.mode === 'firebase' ? firebaseAdapter : demoAdapter;

  // Apply color theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#faf8f3' : '#0d1310');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Apply room accent color dynamically via high-contrast M3 tonal palettes
  useEffect(() => {
    const root = document.documentElement.style;
    const accentKey = roomData?.settings.accentColor?.toLowerCase();
    const palette = accentKey ? ACCENT_M3_PALETTES[accentKey]?.[theme] : undefined;
    if (!palette) {
      root.removeProperty('--md-sys-color-primary');
      root.removeProperty('--md-sys-color-on-primary');
      root.removeProperty('--md-sys-color-primary-container');
      root.removeProperty('--md-sys-color-on-primary-container');
      root.removeProperty('--md-sys-color-secondary-container');
      root.removeProperty('--md-sys-color-on-secondary-container');
      return;
    }
    root.setProperty('--md-sys-color-primary', palette.primary);
    root.setProperty('--md-sys-color-on-primary', palette.onPrimary);
    root.setProperty('--md-sys-color-primary-container', palette.primaryContainer);
    root.setProperty('--md-sys-color-on-primary-container', palette.onPrimaryContainer);
    root.setProperty('--md-sys-color-secondary-container', palette.secondaryContainer);
    root.setProperty('--md-sys-color-on-secondary-container', palette.onSecondaryContainer);
  }, [roomData?.settings.accentColor, theme]);

  // Sync persisted unread-alert watermark whenever room / role / kid changes
  useEffect(() => {
    if (!session) return;
    setLastReadAlertsAt(loadLastReadAlertsAt(session));
  }, [session]);

  // Subscribe to active room
  useEffect(() => {
    if (!session) {
      setRoomData(null);
      setAlerts([]);
      setSnapshots([]);
      return;
    }
    sessionSubscribedAt.current = Date.now();
    seenAlertIds.current.clear();
    const unsub = adapter.subscribeRoom(
      session.roomId,
      (data, nextAlerts, nextSnaps) => {
        setRoomData(data);
        setAlerts(nextAlerts);
        setSnapshots(nextSnaps);

        // Live alert watcher: only pop toast/confetti/browser notification for events
        // created after this session subscribed so historical alerts never replay on reload.
        for (const a of nextAlerts) {
          if (seenAlertIds.current.has(a.id)) continue;
          seenAlertIds.current.add(a.id);
          if (a.createdAt <= sessionSubscribedAt.current) continue;
          const matchesParent = session.role === 'parent' && a.targetRole === 'parent';
          const matchesKid =
            session.role === 'kid' && a.targetRole === 'kid' && a.kidId === session.kidId;
          if (matchesParent || matchesKid || a.targetRole === 'all') {
            if (a.celebrate) fireConfetti();
            showToast(a.title, a.celebrate ? 'gold' : 'default');
            showBrowserNotification(a.title, a.body, { tag: a.id });
          }
        }
      },
      (status, msg) => {
        setSyncStatus(status);
        setSyncMessage(msg);
      }
    );
    return unsub;
  }, [session, adapter, showToast]);

  // Keep persisted read watermark current while NotificationsModal is open
  useEffect(() => {
    if (!notifsOpen || !session) return;
    const latestVisible = alerts.reduce((max, a) => {
      const relevant =
        a.targetRole === 'all' ||
        (session.role === 'parent'
          ? a.targetRole === 'parent'
          : a.targetRole === 'kid' && a.kidId === session.kidId);
      return relevant && a.createdAt > max ? a.createdAt : max;
    }, 0);
    const nextReadAt = Math.max(Date.now(), latestVisible);
    if (nextReadAt > lastReadAlertsAt) {
      setLastReadAlertsAt(nextReadAt);
      saveLastReadAlertsAt(session, nextReadAt);
    }
  }, [notifsOpen, alerts, session, lastReadAlertsAt]);

  const startDemo = () => {
    const next: SessionState = { mode: 'demo', roomId: DEMO_ROOM_ID, role: 'parent' };
    saveSession(next);
    setSession(next);
    setActiveTab('home');
  };

  const handleOpenRoomAsParent = async (roomId: string) => {
    const next = await firebaseAdapter.openRoomAsParent(roomId);
    saveSession(next);
    setSession(next);
    setActiveTab('home');
  };

  const handleParentApproved = (next: SessionState) => {
    saveSession(next);
    setSession(next);
    setActiveTab('home');
  };

  const handleKidApproved = (next: SessionState) => {
    saveSession(next);
    setSession(next);
    setActiveTab('home');
  };

  const handleCreateRoom = async (input: CreateRoomInput) => {
    const next = await firebaseAdapter.createRoom(input);
    saveSession(next);
    setSession(next);
    setActiveTab('home');
  };

  const handleLock = async () => {
    if (
      session?.role === 'kid' &&
      !session.kioskMode &&
      roomData &&
      typeof window !== 'undefined' &&
      !window.confirm('Sign out of Dadbucks on this device?')
    ) {
      return;
    }
    await adapter.lockRoom();
    saveSession(null);
    setSession(null);
    setRoomData(null);
    setSettingsOpen(false);
    setNotifsOpen(false);
  };

  // Auto-return to Kiosk Kid Switcher after 2 minutes of inactivity when Parent is unlocked in Kiosk Mode
  useEffect(() => {
    if (!session?.kioskMode || !session.kioskParentUnlocked) return;
    const IDLE_MS = 2 * 60_000;
    let timer = window.setTimeout(() => {
      const locked: SessionState = {
        ...session,
        role: 'kid',
        kidId: undefined,
        kioskParentUnlocked: false
      };
      saveSession(locked);
      setSession(locked);
      setSettingsOpen(false);
      setNotifsOpen(false);
      setActiveTab('home');
      showToast('Kiosk auto-locked back to Kid Switcher.');
    }, IDLE_MS);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const locked: SessionState = {
          ...session,
          role: 'kid',
          kidId: undefined,
          kioskParentUnlocked: false
        };
        saveSession(locked);
        setSession(locked);
        setSettingsOpen(false);
        setNotifsOpen(false);
        setActiveTab('home');
        showToast('Kiosk auto-locked back to Kid Switcher.');
      }, IDLE_MS);
    };
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [session, showToast]);

  const handleLaunchKiosk = () => {
    if (!session) return;
    const next: SessionState = {
      ...session,
      role: 'kid',
      kidId: undefined,
      kioskMode: true,
      kioskParentUnlocked: false
    };
    saveSession(next);
    setSession(next);
    setSettingsOpen(false);
    setNotifsOpen(false);
    setActiveTab('home');
  };

  const handleReturnToKioskSwitcher = () => {
    if (!session) return;
    const next: SessionState = {
      ...session,
      role: 'kid',
      kidId: undefined,
      kioskMode: true,
      kioskParentUnlocked: false
    };
    saveSession(next);
    setSession(next);
    setSettingsOpen(false);
    setNotifsOpen(false);
    setActiveTab('home');
  };

  const handleDemoSwitchRole = (role: 'parent' | 'kid', kidId?: string) => {
    const next: SessionState = {
      mode: 'demo',
      roomId: DEMO_ROOM_ID,
      role,
      kidId: role === 'kid' ? kidId : undefined
    };
    saveSession(next);
    setSession(next);
    setActiveTab('home');
  };

  const handleDemoReset = () => {
    demoAdapter.resetDemo();
    showToast('Demo family reset to defaults!');
  };

  if (!session) {
    return (
      <Suspense
        fallback={
          <div className="auth-page" role="status">
            <div className="auth-card" style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '2.2rem', marginBottom: 8 }}>💵</div>
              <div className="font-bold">Loading Dadbucks…</div>
            </div>
          </div>
        }
      >
        <AuthGate
          onStartDemo={startDemo}
          onOpenRoomAsParent={handleOpenRoomAsParent}
          onCreateRoom={handleCreateRoom}
          onRequestCoParent={(rid, label, onApproved, onErr) =>
            firebaseAdapter.requestCoParentAccess(rid, label, onApproved, onErr)
          }
          onCancelCoParentRequest={(rid) => firebaseAdapter.cancelCoParentRequest(rid)}
          onParentApproved={handleParentApproved}
          onRequestKidDevice={(rid, label, onApproved, onErr) =>
            firebaseAdapter.requestKidDeviceAccess(rid, label, onApproved, onErr)
          }
          onSignInKidGoogle={() => firebaseAdapter.signInKidWithGoogle()}
          onRequestKidGoogleAccess={(rid, onApproved, onErr) =>
            firebaseAdapter.requestKidGoogleAccess(rid, onApproved, onErr)
          }
          onSignInKidPin={(rid, pin, kidId) => firebaseAdapter.signInKidWithPin(rid, pin, kidId)}
          onKidApproved={handleKidApproved}
          onWatchParentAuth={(cb) => firebaseAdapter.watchParentAuth(cb)}
          onSignInGoogle={() => firebaseAdapter.signInParentWithGoogle()}
          onSignInEmail={(em, pw) => firebaseAdapter.signInParentWithEmail(em, pw)}
          onCreateEmailAccount={(em, pw) => firebaseAdapter.createParentWithEmail(em, pw)}
          onSignOutParent={() => firebaseAdapter.signOutParent()}
        />
      </Suspense>
    );
  }

  if (!roomData) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.2rem', marginBottom: 8 }}>💵</div>
          <div className="font-bold">Loading Dadbucks room...</div>
          <div className="text-sm text-muted mt-2">{syncMessage || 'Connecting'}</div>
          <button type="button" className="btn mt-3" onClick={handleLock}>
            Back to Sign In
          </button>
        </div>
      </div>
    );
  }

  // Family Shared-Tablet Kiosk Switcher
  if (session.kioskMode && !session.kioskParentUnlocked && !session.kidId) {
    return (
      <Suspense
        fallback={
          <div className="auth-page" role="status">
            <div className="auth-card" style={{ textAlign: 'center' }}>
              <div className="font-bold">Loading Family Kiosk…</div>
            </div>
          </div>
        }
      >
        <KioskOverlay
          roomId={session.roomId}
          data={roomData}
          onSelectKid={(kidId) => {
            const next: SessionState = {
              ...session,
              role: 'kid',
              kidId,
              kioskMode: true,
              kioskParentUnlocked: false
            };
            saveSession(next);
            setSession(next);
            setActiveTab('home');
          }}
          onUnlockParent={() => {
            const next: SessionState = {
              ...session,
              role: 'parent',
              kidId: undefined,
              kioskMode: true,
              kioskParentUnlocked: true
            };
            saveSession(next);
            setSession(next);
            setActiveTab('home');
          }}
          onExitKiosk={() => {
            const next: SessionState = {
              ...session,
              role: 'parent',
              kidId: undefined,
              kioskMode: false,
              kioskParentUnlocked: false
            };
            saveSession(next);
            setSession(next);
            setActiveTab('home');
          }}
        />
      </Suspense>
    );
  }

  const unreadCount = alerts.filter((a) => {
    if (a.createdAt <= lastReadAlertsAt) return false;
    if (a.targetRole === 'all') return true;
    if (session.role === 'parent') return a.targetRole === 'parent';
    return a.targetRole === 'kid' && a.kidId === session.kidId;
  }).length;

  const pendingApprovalCount =
    Object.values(roomData.choreClaims).filter((c) => c.status === 'pending_approval').length +
    Object.values(roomData.redemptions).filter(
      (r) => r.status === 'pending' || r.status === 'approved'
    ).length +
    Object.values(roomData.requests).filter((q) => q.status === 'pending').length;

  const activeKidId = session.role === 'kid' ? session.kidId ?? roomData.kidOrder[0] : undefined;
  const kidOpenChoresCount = activeKidId
    ? getChoresForKid(roomData, activeKidId, Date.now(), roomData.settings.timeZone).myChores.length
    : 0;

  const navItems: NavItem[] =
    session.role === 'parent'
      ? [
          {
            id: 'home',
            label: 'Dashboard',
            icon: <LayoutDashboard size={18} />,
            badge: pendingApprovalCount
          },
          { id: 'chores', label: 'Chores', icon: <CheckSquare size={18} /> },
          { id: 'rewards', label: 'Rewards', icon: <Gift size={18} /> },
          { id: 'ledger', label: 'Ledger', icon: <History size={18} /> },
          { id: 'board', label: 'Board', icon: <Trophy size={18} /> }
        ]
      : [
          { id: 'home', label: 'Wallet', icon: <Wallet size={18} /> },
          {
            id: 'chores',
            label: 'Chores',
            icon: <CheckSquare size={18} />,
            badge: kidOpenChoresCount
          },
          { id: 'rewards', label: 'Store', icon: <Gift size={18} /> },
          { id: 'ledger', label: 'History', icon: <History size={18} /> },
          { id: 'board', label: 'Board', icon: <Home size={18} /> }
        ];

  return (
    <AppShell
      data={roomData}
      session={session}
      syncStatus={syncStatus}
      syncMessage={syncMessage}
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      unreadAlertCount={unreadCount}
      onOpenNotifications={() => {
        setModalPrevReadAt(lastReadAlertsAt);
        const latestVisible = alerts.reduce((max, a) => {
          const relevant =
            a.targetRole === 'all' ||
            (session.role === 'parent'
              ? a.targetRole === 'parent'
              : a.targetRole === 'kid' && a.kidId === activeKidId);
          return relevant && a.createdAt > max ? a.createdAt : max;
        }, 0);
        const nextReadAt = Math.max(Date.now(), latestVisible);
        setLastReadAlertsAt(nextReadAt);
        saveLastReadAlertsAt(session, nextReadAt);
        setNotifsOpen(true);
      }}
      onOpenSettings={session.role === 'parent' ? () => setSettingsOpen(true) : undefined}
      onLock={handleLock}
      onSwitchKiosk={session.kioskMode ? handleReturnToKioskSwitcher : undefined}
      kioskReturnLabel={session.kioskMode && session.kioskParentUnlocked ? 'Return to Kiosk' : 'Switch Kid'}
      pendingQueueCount={adapter.getDiagnostics().pendingQueueCount}
      onSyncQueueNow={
        adapter.syncNow
          ? async () => {
              const res = await adapter.syncNow!();
              if (res && res.failed.length > 0) {
                showToast(
                  `Synced ${res.synced}, ${res.failed.length} failed — review or discard conflicts.`,
                  'error'
                );
              } else {
                showToast('All queued changes synced!');
              }
            }
          : undefined
      }
      onListQueue={adapter.listQueuedMutations ? () => adapter.listQueuedMutations!() : undefined}
      onDiscardQueueItem={
        adapter.discardQueuedMutation
          ? async (id) => {
              await adapter.discardQueuedMutation!(id);
              showToast('Queued item discarded.');
            }
          : undefined
      }
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onDemoSwitchRole={session.mode === 'demo' ? handleDemoSwitchRole : undefined}
      onDemoReset={session.mode === 'demo' ? handleDemoReset : undefined}
    >
      <Suspense
        fallback={
          <div className="card-subtle text-sm text-muted" role="status">
            Loading view…
          </div>
        }
      >
        {session.role === 'parent' ? (
          <>
            {activeTab === 'home' && <ParentDashboard data={roomData} adapter={adapter} />}
            {activeTab === 'chores' && <ParentChoresView data={roomData} adapter={adapter} />}
            {activeTab === 'rewards' && <ParentRewardsView data={roomData} adapter={adapter} />}
            {activeTab === 'ledger' && (
              <ActivityLedgerView data={roomData} role="parent" adapter={adapter} />
            )}
            {activeTab === 'board' && <LeaderboardView data={roomData} role="parent" />}
          </>
        ) : activeKidId ? (
          <>
            {activeTab === 'home' && (
              <KidHomeView
                data={roomData}
                kidId={activeKidId}
                adapter={adapter}
                onGoToRewards={() => setActiveTab('rewards')}
              />
            )}
            {activeTab === 'chores' && (
              <KidChoresView data={roomData} kidId={activeKidId} adapter={adapter} />
            )}
            {activeTab === 'rewards' && (
              <KidRewardsView data={roomData} kidId={activeKidId} adapter={adapter} />
            )}
            {activeTab === 'ledger' && (
              <ActivityLedgerView
                data={roomData}
                role="kid"
                kidId={activeKidId}
                adapter={adapter}
              />
            )}
            {activeTab === 'board' && (
              <LeaderboardView data={roomData} role="kid" currentKidId={activeKidId} />
            )}
          </>
        ) : null}
      </Suspense>

      {settingsOpen && session.role === 'parent' && (
        <Suspense fallback={null}>
          <RoomSettingsModal
            roomId={session.roomId}
            data={roomData}
            snapshots={snapshots}
            adapter={adapter}
            onClose={() => setSettingsOpen(false)}
            onLaunchKiosk={handleLaunchKiosk}
          />
        </Suspense>
      )}

      {notifsOpen && (
        <Suspense fallback={null}>
          <NotificationsModal
            alerts={alerts}
            role={session.role}
            kidId={activeKidId}
            settings={roomData.settings}
            adapter={adapter}
            previousLastReadAt={modalPrevReadAt}
            onSelectAlert={(alert) => {
              if (session.role === 'parent') {
                if (alert.type === 'bonus' || alert.type === 'fine') {
                  setActiveTab('ledger');
                } else {
                  setActiveTab('home');
                }
              } else {
                if (alert.type === 'chore_approved' || alert.type === 'chore_rejected') {
                  setActiveTab('chores');
                } else if (
                  alert.type === 'redemption_approved' ||
                  alert.type === 'redemption_fulfilled' ||
                  alert.type === 'redemption_declined'
                ) {
                  setActiveTab('home');
                } else {
                  setActiveTab('ledger');
                }
              }
            }}
            onClose={() => setNotifsOpen(false)}
          />
        </Suspense>
      )}
    </AppShell>
  );
}

export default App;
