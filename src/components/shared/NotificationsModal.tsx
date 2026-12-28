import { useEffect, useState } from 'react';
import { Bell, Check, X } from 'lucide-react';
import { formatRelativeTime } from '../../engine/normalize';
import type { AlertEvent, Role } from '../../types/dadbucks';
import {
  getNotificationPermissionState,
  showBrowserNotification,
  type NotificationPermissionState
} from '../../utils/celebrate';

interface NotificationsModalProps {
  alerts: AlertEvent[];
  role: Role;
  kidId?: string;
  previousLastReadAt?: number;
  onClose: () => void;
}

export function NotificationsModal({
  alerts,
  role,
  kidId,
  previousLastReadAt = 0,
  onClose
}: NotificationsModalProps) {
  const [perm, setPerm] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState()
  );
  const [testSent, setTestSent] = useState(false);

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

  const visibleAlerts = alerts.filter((a) => {
    if (a.targetRole === 'all') return true;
    if (role === 'parent') return a.targetRole === 'parent';
    return a.targetRole === 'kid' && a.kidId === kidId;
  });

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
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleSendTest}
                >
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
          </div>

          {visibleAlerts.length === 0 ? (
            <div className="empty-state">No alerts yet. Activity will show up here in real time!</div>
          ) : (
            visibleAlerts.slice(0, 20).map((alert) => {
              const isNew = previousLastReadAt > 0 && alert.createdAt > previousLastReadAt;
              return (
                <div key={alert.id} className="list-row">
                  <div className="row-main">
                    <div className="row-icon">
                      {alert.celebrate
                        ? '🎉'
                        : alert.type === 'fine'
                          ? '⚠️'
                          : alert.type.includes('redemption')
                            ? '🎁'
                            : '✨'}
                    </div>
                    <div>
                      <div className="row-title flex items-center gap-2 flex-wrap">
                        <span>{alert.title}</span>
                        {isNew && <span className="pill pill-emerald">New</span>}
                      </div>
                      <div className="row-meta">{alert.body}</div>
                      <div className="text-xs text-muted mt-2">
                        {formatRelativeTime(alert.createdAt)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
