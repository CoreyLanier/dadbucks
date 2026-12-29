import { useState } from 'react';
import { Copy, Smartphone, Users } from 'lucide-react';
import type { DiagnosticsInfo, RoomDataAdapter } from '../../../services/dataAdapter';
import type {
  ApprovedKidDevice,
  ParentAccessState,
  PendingDevice,
  RoomData
} from '../../../types/dadbucks';
import { useToast } from '../../../context/ToastContext';
import { QrCodeBox } from '../../shared/QrCodeBox';

interface SettingsDevicesTabProps {
  roomId: string;
  data: RoomData;
  adapter: RoomDataAdapter;
  diag: DiagnosticsInfo;
  parentAccess: ParentAccessState;
  pendingDevices: PendingDevice[];
  approvedDevices: ApprovedKidDevice[];
}

export function SettingsDevicesTab({
  roomId,
  data,
  adapter,
  diag,
  parentAccess,
  pendingDevices,
  approvedDevices
}: SettingsDevicesTabProps) {
  const { showToast } = useToast();
  const [selectedKidForDevice, setSelectedKidForDevice] = useState<Record<string, string>>({});

  const copyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Invite link copied!');
    } catch {
      showToast(url);
    }
  };

  return (
    <>
      <button type="button" className="btn btn-block mb-3" onClick={copyInvite}>
        <Copy size={15} /> Copy Room Invite Link ({roomId})
      </button>

      <div className="font-bold text-sm mb-2">Quick-Join QR Codes</div>
      <div className="grid-2">
        <QrCodeBox
          url={`${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}&tab=kid`}
          label="Kid Device Pairing"
          hint="Scan on kid's phone/tablet"
        />
        <QrCodeBox
          url={`${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}&tab=coparent`}
          label="Co-Parent Invite"
          hint="Scan on partner's phone"
        />
      </div>

      <hr className="divider" />
      <div className="font-bold text-sm mb-2">
        <Users size={14} style={{ verticalAlign: 'text-bottom' }} /> Co-Parents
      </div>
      {diag.mode === 'demo' ? (
        <div className="card-subtle text-xs text-muted">
          Co-parent access is available in live Firebase rooms.
        </div>
      ) : (
        <div className="card-subtle">
          {parentAccess.isOwner && parentAccess.pending.length > 0 && (
            <div className="mb-2">
              <div className="text-xs font-bold mb-1">Pending co-parent requests</div>
              {parentAccess.pending.map((req) => (
                <div key={req.uid} className="list-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <div>
                    <div className="row-title text-sm">{req.label}</div>
                    <div className="row-meta">
                      {req.email ? `${req.email} · ` : ''}
                      Requested {new Date(req.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={async () => {
                        if (!adapter.approvePendingParent) return;
                        try {
                          await adapter.approvePendingParent(req.uid, req.label, req.email);
                          showToast(`Approved ${req.label} as co-parent!`);
                        } catch (err) {
                          showToast(
                            err instanceof Error ? err.message : 'Approval failed',
                            'error'
                          );
                        }
                      }}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        if (!adapter.rejectPendingParent) return;
                        try {
                          await adapter.rejectPendingParent(req.uid);
                          showToast(`Dismissed ${req.label}`);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Dismiss failed', 'error');
                        }
                      }}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {parentAccess.approved.length > 0 && (
            <div className="mb-2">
              <div className="text-xs font-bold mb-1">Authorized parents</div>
              {parentAccess.approved.map((p) => (
                <div key={p.uid} className="list-row">
                  <div>
                    <div className="row-title text-sm flex items-center gap-2 flex-wrap">
                      <span>{p.label}</span>
                      {p.isOwner && <span className="pill pill-gold">Owner</span>}
                      {p.uid === parentAccess.currentUid && (
                        <span className="pill pill-muted">You</span>
                      )}
                    </div>
                    <div className="row-meta">
                      {p.email ? `${p.email}` : p.isOwner ? 'Room owner' : 'Co-parent'}
                      {p.approvedAt
                        ? ` · Added ${new Date(p.approvedAt).toLocaleDateString()}`
                        : ''}
                    </div>
                  </div>
                  {parentAccess.isOwner && !p.isOwner && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        if (!adapter.revokeCoParent) return;
                        try {
                          await adapter.revokeCoParent(p.uid);
                          showToast(`Revoked access for ${p.label}`);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Revoke failed', 'error');
                        }
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {parentAccess.isOwner ? (
            <div className="text-xs text-muted">
              To invite a co-parent, share Room ID <strong>{roomId}</strong>. Have them sign in with
              Google or Email under <strong>Parent Open</strong> and tap{' '}
              <strong>Request Co-Parent Access</strong>.
            </div>
          ) : (
            <div className="text-xs text-muted">
              Only the room owner can approve or revoke co-parent accounts.
            </div>
          )}
        </div>
      )}

      <hr className="divider" />
      <div className="font-bold text-sm mb-2">
        <Smartphone size={14} style={{ verticalAlign: 'text-bottom' }} /> Kid Devices
      </div>
      {diag.mode === 'demo' ? (
        <div className="card-subtle text-xs text-muted">
          Device pairing is available in live Firebase rooms.
        </div>
      ) : (
        <div className="card-subtle">
          {pendingDevices.length === 0 && approvedDevices.length === 0 ? (
            <div className="text-xs text-muted">
              No kid devices paired yet. On a kid&apos;s device, open the <strong>Kid Device</strong>{' '}
              tab, enter Room ID <strong>{roomId}</strong>, and tap Request Device Approval.
            </div>
          ) : (
            <>
              {pendingDevices.length > 0 && (
                <div className="mb-2">
                  <div className="text-xs font-bold mb-1">Pending requests</div>
                  {pendingDevices.map((dev) => {
                    const kidChoice = selectedKidForDevice[dev.uid] || data.kidOrder[0] || '';
                    return (
                      <div key={dev.uid} className="list-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <div>
                          <div className="row-title text-sm">{dev.label}</div>
                          <div className="row-meta">
                            Requested {new Date(dev.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={kidChoice}
                            onChange={(e) =>
                              setSelectedKidForDevice((prev) => ({
                                ...prev,
                                [dev.uid]: e.target.value
                              }))
                            }
                          >
                            {data.kidOrder.map((kidId) => (
                              <option key={kidId} value={kidId}>
                                {data.kids[kidId]?.name ?? kidId}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={async () => {
                              if (!kidChoice || !adapter.approvePendingDevice) return;
                              try {
                                await adapter.approvePendingDevice(dev.uid, kidChoice, dev.label);
                                showToast(`Approved ${dev.label}!`);
                              } catch (err) {
                                showToast(
                                  err instanceof Error ? err.message : 'Approval failed',
                                  'error'
                                );
                              }
                            }}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={async () => {
                              if (!adapter.rejectPendingDevice) return;
                              try {
                                await adapter.rejectPendingDevice(dev.uid);
                                showToast(`Dismissed ${dev.label}`);
                              } catch (err) {
                                showToast(
                                  err instanceof Error ? err.message : 'Dismiss failed',
                                  'error'
                                );
                              }
                            }}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {approvedDevices.length > 0 && (
                <div>
                  <div className="text-xs font-bold mb-1">Approved devices</div>
                  {approvedDevices.map((dev) => (
                    <div key={dev.uid} className="list-row">
                      <div>
                        <div className="row-title text-sm">
                          {dev.label || 'Kid device'} → {data.kids[dev.kidId]?.name ?? dev.kidId}
                        </div>
                        {dev.approvedAt && (
                          <div className="row-meta">
                            Approved {new Date(dev.approvedAt).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          if (!adapter.revokeKidDevice) return;
                          try {
                            await adapter.revokeKidDevice(dev.uid);
                            showToast('Device revoked');
                          } catch (err) {
                            showToast(
                              err instanceof Error ? err.message : 'Revoke failed',
                              'error'
                            );
                          }
                        }}
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
