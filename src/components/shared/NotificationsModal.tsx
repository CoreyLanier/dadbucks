import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { formatRelativeTime } from '../../engine/normalize';
import type { AlertEvent, Role } from '../../types/dadbucks';

interface NotificationsModalProps {
  alerts: AlertEvent[];
  role: Role;
  kidId?: string;
  onClose: () => void;
}

export function NotificationsModal({ alerts, role, kidId, onClose }: NotificationsModalProps) {
  const [perm, setPerm] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const visibleAlerts = alerts.filter((a) => {
    if (a.targetRole === 'all') return true;
    if (role === 'parent') return a.targetRole === 'parent';
    return a.targetRole === 'kid' && a.kidId === kidId;
  });

  const requestBrowserPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setPerm(result);
    } catch {
      // ignore
    }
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
                    ? 'Enabled on this device'
                    : perm === 'denied'
                      ? 'Blocked in browser settings'
                      : perm === 'unsupported'
                        ? 'Not supported in this browser'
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
            </div>
          </div>

          {visibleAlerts.length === 0 ? (
            <div className="empty-state">No alerts yet. Activity will show up here in real time!</div>
          ) : (
            visibleAlerts.slice(0, 20).map((alert) => (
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
                    <div className="row-title">{alert.title}</div>
                    <div className="row-meta">{alert.body}</div>
                    <div className="text-xs text-muted mt-2">
                      {formatRelativeTime(alert.createdAt)}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
