import { useEffect, useState } from 'react';
import { Bell, Check, ChevronRight, Moon, Volume2, Vibrate, X } from 'lucide-react';
import { DEFAULT_FCM_VAPID_KEY } from '../../config/firebase';
import { formatRelativeTime } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import { isPushApiSupported } from '../../services/pushService';
import type { AlertEvent, Role, RoomSettings } from '../../types/dadbucks';
import {
  getFeedbackPrefs,
  getNotificationPermissionState,
  setFeedbackPrefs,
  showBrowserNotification,
  type NotificationPermissionState
} from '../../utils/celebrate';
import { useEscapeKey } from '../../utils/useEscapeKey';

interface NotificationsModalProps {
  alerts: AlertEvent[];
  role: Role;
  kidId?: string;
  settings?: RoomSettings;
  adapter?: RoomDataAdapter;
  previousLastReadAt?: number;
  onSelectAlert?: (alert: AlertEvent) => void;
  onClose: () => void;
}

type AlertFilter = 'all' | 'unread' | 'chores' | 'rewards';

function isToday(ts: number): boolean {
  const now = new Date();
  const d = new Date(ts);
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function NotificationsModal({
  alerts,
  role,
  kidId,
  settings,
  adapter,
  previousLastReadAt = 0,
  onSelectAlert,
  onClose
}: NotificationsModalProps) {
  const [perm, setPerm] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState()
  );
  const [testSent, setTestSent] = useState(false);
  const [filter, setFilter] = useState<AlertFilter>('all');
  const [prefs, setPrefs] = useState(() => getFeedbackPrefs());
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const effectiveVapidKey = (settings?.fcmVapidKey || DEFAULT_FCM_VAPID_KEY || '').trim();
  const canEnablePush = Boolean(adapter?.enableBackgroundPush && isPushApiSupported() && effectiveVapidKey);

  const handleEnableBackgroundPush = async () => {
    if (!adapter?.enableBackgroundPush || !effectiveVapidKey) return;
    setPushBusy(true);
    setPushStatus(null);
    try {
      await adapter.enableBackgroundPush(effectiveVapidKey, role, kidId);
      setPerm(getNotificationPermissionState());
      setPushStatus('Background Web Push enabled on this device!');
    } catch (err) {
      setPushStatus(err instanceof Error ? err.message : 'Could not enable background push');
    } finally {
      setPushBusy(false);
    }
  };

  useEscapeKey(onClose);

  useEffect(() => {
    const syncPermission = () => setPerm(getNotificationPermissionState());
    syncPermission();
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);

    let permStatus: PermissionStatus | null = null;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permStatus = status;
          status.onchange = syncPermission;
        })
        .catch(() => {
          // Safari / unsupported browsers
        });
    }

    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
      if (permStatus) permStatus.onchange = null;
    };
  }, []);

  const visibleAlerts = alerts
    .filter((a) => {
      if (a.targetRole === 'all') return true;
      if (role === 'parent') return a.targetRole === 'parent';
      return a.targetRole === 'kid' && a.kidId === kidId;
    })
    .filter((a) => {
      if (filter === 'unread') return previousLastReadAt > 0 && a.createdAt > previousLastReadAt;
      if (filter === 'chores') {
        return a.type.includes('chore') || a.type === 'bounty_claimed';
      }
      if (filter === 'rewards') {
        return a.type.includes('redemption') || a.type.includes('request');
      }
      return true;
    })
    .slice(0, 30);

  const todayAlerts = visibleAlerts.filter((a) => isToday(a.createdAt));
  const earlierAlerts = visibleAlerts.filter((a) => !isToday(a.createdAt));

  const requestBrowserPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      if (result === 'granted' || result === 'denied' || result === 'default') {
        setPerm(result);
      } else {
        setPerm(getNotificationPermissionState());
      }
    } catch {
      setPerm(getNotificationPermissionState());
    }
  };

  const handleSendTest = () => {
    showBrowserNotification('Dadbucks Alerts Active', 'You will see live family updates here.', {
      tag: 'dadbucks-test'
    });
    setTestSent(true);
    window.setTimeout(() => setTestSent(false), 2500);
  };

  const renderAlertRow = (alert: AlertEvent) => {
    const isNew = previousLastReadAt > 0 && alert.createdAt > previousLastReadAt;
    const icon = alert.celebrate
      ? '🎉'
      : alert.type === 'fine'
        ? '⚠️'
        : alert.type.includes('redemption')
          ? '🎁'
          : alert.type === 'streak_pause'
            ? '🏖️'
            : '✨';

    return (
      <button
        key={alert.id}
        type="button"
        className="alert-action-row"
        onClick={() => {
          onSelectAlert?.(alert);
          onClose();
        }}
      >
        <div className="row-main" style={{ flex: 1, minWidth: 0 }}>
          <div className="row-icon">{icon}</div>
          <div style={{ textAlign: 'left', minWidth: 0 }}>
            <div className="row-title flex items-center gap-2 flex-wrap">
              <span>{alert.title}</span>
              {isNew && <span className="pill pill-emerald">New</span>}
            </div>
            <div className="row-meta">{alert.body}</div>
            <div className="text-xs text-muted mt-1">{formatRelativeTime(alert.createdAt)}</div>
          </div>
        </div>
        {onSelectAlert && <ChevronRight size={16} className="text-muted" aria-hidden="true" />}
      </button>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Alerts and notifications"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title flex items-center gap-2">
            <Bell size={18} /> Alerts &amp; Notifications
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">
          <div className="card-subtle mb-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="font-bold text-sm">Browser Alerts</div>
                <div className="text-xs text-muted">
                  Status:{' '}
                  {perm === 'granted'
                    ? 'Enabled on this device while Dadbucks is open'
                    : perm === 'denied'
                      ? 'Blocked in browser settings — allow notifications for this site to re-enable'
                      : perm === 'unsupported'
                        ? 'Not supported in this browser (on iOS, install to Home Screen first)'
                        : 'Not enabled yet'}
                </div>
              </div>
              {perm === 'default' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={requestBrowserPermission}
                >
                  Enable Alerts
                </button>
              )}
              {perm === 'granted' && (
                <button type="button" className="btn btn-sm" onClick={handleSendTest}>
                  {testSent ? (
                    <>
                      <Check size={14} aria-hidden="true" /> Sent
                    </>
                  ) : (
                    'Test Alert'
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap mt-3">
              <button
                type="button"
                className={`filter-pill ${prefs.sound ? 'active' : ''}`}
                aria-pressed={prefs.sound}
                onClick={() => setPrefs(setFeedbackPrefs({ sound: !prefs.sound }))}
              >
                <Volume2 size={13} aria-hidden="true" /> Sound {prefs.sound ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className={`filter-pill ${prefs.haptics ? 'active' : ''}`}
                aria-pressed={prefs.haptics}
                onClick={() => setPrefs(setFeedbackPrefs({ haptics: !prefs.haptics }))}
              >
                <Vibrate size={13} aria-hidden="true" /> Haptics {prefs.haptics ? 'On' : 'Off'}
              </button>
              {settings?.quietHoursEnabled && (
                <span className="pill pill-muted">
                  <Moon size={12} aria-hidden="true" /> Quiet {settings.quietHoursStart ?? '21:00'}–{settings.quietHoursEnd ?? '07:00'}
                </span>
              )}
            </div>

            {adapter?.enableBackgroundPush && (
              <div className="mt-3 pt-2" style={{ borderTop: '1px solid var(--border)' }}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="font-bold text-xs">Background Web Push (Blaze FCM)</div>
                    <div className="text-xs text-muted">
                      {effectiveVapidKey
                        ? 'Receive alerts even when Dadbucks is closed (respects Quiet Hours).'
                        : 'Add your Firebase Cloud Messaging VAPID key in Room Settings to activate.'}
                    </div>
                  </div>
                  {canEnablePush && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={pushBusy}
                      onClick={handleEnableBackgroundPush}
                    >
                      {pushBusy ? 'Registering...' : 'Enable Push'}
                    </button>
                  )}
                </div>
                {pushStatus && <div className="text-xs text-muted mt-1">{pushStatus}</div>}
              </div>
            )}
          </div>

          <div className="filter-row mb-3">
            {([
              ['all', 'All'],
              ['unread', 'New'],
              ['chores', 'Chores'],
              ['rewards', 'Rewards']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`filter-pill ${filter === id ? 'active' : ''}`}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {visibleAlerts.length === 0 ? (
            <div className="empty-state">No matching alerts yet.</div>
          ) : (
            <div className="alert-groups">
              {todayAlerts.length > 0 && (
                <div className="mb-3">
                  <div className="stat-label mb-2">Today</div>
                  <div className="alert-list">{todayAlerts.map(renderAlertRow)}</div>
                </div>
              )}
              {earlierAlerts.length > 0 && (
                <div>
                  <div className="stat-label mb-2">Earlier</div>
                  <div className="alert-list">{earlierAlerts.map(renderAlertRow)}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
