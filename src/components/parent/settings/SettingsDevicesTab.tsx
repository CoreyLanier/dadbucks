import { useState } from 'react';
import { Copy, KeyRound, Smartphone, Users } from 'lucide-react';
import type { DiagnosticsInfo, RoomDataAdapter } from '../../../services/dataAdapter';
import type {
  ApprovedKidDevice,
  KidAccessConfig,
  ParentAccessState,
  PendingDevice,
  RoomData
} from '../../../types/dadbucks';
import { useToast } from '../../../context/ToastContext';
import { isValidKioskPin } from '../../../utils/pin';
import { QrCodeBox } from '../../shared/QrCodeBox';

interface SettingsDevicesTabProps {
  roomId: string;
  data: RoomData;
  adapter: RoomDataAdapter;
  diag: DiagnosticsInfo;
  parentAccess: ParentAccessState;
  pendingDevices: PendingDevice[];
  approvedDevices: ApprovedKidDevice[];
  kidAccess?: Record<string, KidAccessConfig>;
}

export function SettingsDevicesTab({
  roomId,
  data,
  adapter,
  diag,
  parentAccess,
  pendingDevices,
  approvedDevices,
  kidAccess = {}
}: SettingsDevicesTabProps) {
  const { showToast } = useToast();
  const [selectedKidForDevice, setSelectedKidForDevice] = useState<Record<string, string>>({});
  const [emailDrafts, setEmailDrafts] = useState<Record<string, string>>({});
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});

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
        <KeyRound size={14} style={{ verticalAlign: 'text-bottom' }} /> Persistent Kid Login (Google &amp; 4-Digit PIN)
      </div>
      {diag.mode === 'demo' ? (
        <div className="card-subtle text-xs text-muted">
          Kid Google accounts and 4-digit PINs are available in live Firebase rooms.
        </div>
      ) : (
        <div className="card-subtle">
          <div className="text-xs text-muted mb-2">
            Link a child&apos;s <strong>Google email</strong> so they stay logged in across phones
            and tablets automatically, or set a <strong>4-digit PIN</strong> for kids without a
            Google account so they can sign in on their phone without waiting for an invite link.
          </div>
          {data.kidOrder.map((kidId) => {
            const kid = data.kids[kidId];
            if (!kid) return null;
            const cfg = kidAccess[kidId] ?? {};
            const emailVal = emailDrafts[kidId] ?? cfg.googleEmail ?? '';
            const pinVal = pinDrafts[kidId] ?? '';
            return (
              <div
                key={kidId}
                className="list-row"
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="row-title text-sm flex items-center gap-2">
                    <span>{kid.avatar}</span>
                    <span>{kid.name}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {cfg.googleEmail && <span className="pill pill-emerald">Google linked</span>}
                    {cfg.pinHash && <span className="pill pill-gold">PIN set</span>}
                    {!cfg.googleEmail && !cfg.pinHash && (
                      <span className="pill pill-muted">Device pairing only</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="email"
                    placeholder="Kid's Google email (optional)"
                    value={emailVal}
                    onChange={(e) =>
                      setEmailDrafts((prev) => ({ ...prev, [kidId]: e.target.value }))
                    }
                    style={{ flex: 1, minWidth: 180 }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      if (!adapter.setKidAccessConfig) return;
                      try {
                        await adapter.setKidAccessConfig(kidId, {
                          googleEmail: emailVal.trim() || null
                        });
                        setEmailDrafts((prev) => {
                          const next = { ...prev };
                          delete next[kidId];
                          return next;
                        });
                        showToast(
                          emailVal.trim()
                            ? `Linked Google email for ${kid.name}!`
                            : `Cleared Google email for ${kid.name}.`
                        );
                      } catch (err) {
                        showToast(
                          err instanceof Error ? err.message : 'Failed to save Google email',
                          'error'
                        );
                      }
                    }}
                  >
                    Save Email
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder={cfg.pinHash ? 'New 4-digit PIN' : 'Set 4-digit PIN'}
                    value={pinVal}
                    onChange={(e) =>
                      setPinDrafts((prev) => ({
                        ...prev,
                        [kidId]: e.target.value.replace(/\D/g, '').slice(0, 4)
                      }))
                    }
                    style={{ width: 150 }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={async () => {
                      if (!adapter.setKidAccessConfig) return;
                      if (!isValidKioskPin(pinVal)) {
                        showToast('Enter exactly 4 digits for the kid PIN.', 'error');
                        return;
                      }
                      try {
                        await adapter.setKidAccessConfig(kidId, { pin: pinVal });
                        setPinDrafts((prev) => ({ ...prev, [kidId]: '' }));
                        showToast(`4-digit PIN saved for ${kid.name}!`);
                      } catch (err) {
                        showToast(
                          err instanceof Error ? err.message : 'Failed to save PIN',
                          'error'
                        );
                      }
                    }}
                  >
                    {cfg.pinHash ? 'Update PIN' : 'Set PIN'}
                  </button>
                  {cfg.pinHash && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        if (!adapter.setKidAccessConfig) return;
                        try {
                          await adapter.setKidAccessConfig(kidId, { pin: null });
                          showToast(`Cleared PIN for ${kid.name}.`);
                        } catch (err) {
                          showToast(
                            err instanceof Error ? err.message : 'Failed to clear PIN',
                            'error'
                          );
                        }
                      }}
                    >
                      Clear PIN
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <hr className="divider" />
      <div className="font-bold text-sm mb-2">
        <Smartphone size={14} style={{ verticalAlign: 'text-bottom' }} /> Kid Devices &amp; Active Logins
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
                          <div className="row-title text-sm flex items-center gap-2 flex-wrap">
                            <span>{dev.label}</span>
                            {dev.authMethod === 'google' && (
                              <span className="pill pill-emerald">Google</span>
                            )}
                          </div>
                          <div className="row-meta">
                            {dev.email ? `${dev.email} · ` : ''}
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
                                await adapter.approvePendingDevice(dev.uid, kidChoice, dev.label, {
                                  email: dev.email,
                                  authMethod: dev.authMethod
                                });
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
                        <div className="row-title text-sm flex items-center gap-2 flex-wrap">
                          <span>
                            {dev.label || 'Kid device'} → {data.kids[dev.kidId]?.name ?? dev.kidId}
                          </span>
                          {dev.authMethod === 'google' && (
                            <span className="pill pill-emerald">Google</span>
                          )}
                          {dev.authMethod === 'pin' && (
                            <span className="pill pill-gold">PIN</span>
                          )}
                        </div>
                        <div className="row-meta">
                          {dev.email ? `${dev.email} · ` : ''}
                          {dev.approvedAt
                            ? `Approved ${new Date(dev.approvedAt).toLocaleDateString()}`
                            : 'Active'}
                        </div>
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
