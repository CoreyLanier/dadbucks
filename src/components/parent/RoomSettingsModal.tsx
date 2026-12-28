import { useEffect, useState } from 'react';
import { useEscapeKey } from '../../utils/useEscapeKey';
import {
  Copy,
  Download,
  Lock,
  Plus,
  Save,
  Settings,
  Smartphone,
  Trash2,
  Upload,
  Users,
  X
} from 'lucide-react';
import { QrCodeBox } from '../shared/QrCodeBox';
import { hashKioskPin, isValidKioskPin } from '../../utils/pin';
import {
  ACCENT_PRESETS,
  AVATAR_PRESETS,
  KID_COLOR_PRESETS,
  ROOM_ICON_PRESETS,
  TIMEZONE_PRESETS
} from '../../data/starterTemplates';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type {
  ApprovedKidDevice,
  BannerStyle,
  CloudSnapshot,
  ParentAccessState,
  PendingDevice,
  RoomData
} from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';

interface RoomSettingsModalProps {
  roomId: string;
  data: RoomData;
  snapshots: CloudSnapshot[];
  adapter: RoomDataAdapter;
  onClose: () => void;
  onLaunchKiosk?: () => void;
}

export function RoomSettingsModal({
  roomId,
  data,
  snapshots,
  adapter,
  onClose,
  onLaunchKiosk
}: RoomSettingsModalProps) {
  const { showToast } = useToast();
  const s = data.settings;
  const [familyName, setFamilyName] = useState(s.familyName);
  const [roomIcon, setRoomIcon] = useState(s.roomIcon);
  const [accentColor, setAccentColor] = useState(s.accentColor);
  const [timeZone, setTimeZone] = useState(s.timeZone);
  const [bannerText, setBannerText] = useState(s.bannerText);
  const [bannerIcon, setBannerIcon] = useState(s.bannerIcon || '✨');
  const [bannerStyle, setBannerStyle] = useState<BannerStyle>(s.bannerStyle || 'emerald');
  const [allowNegativeBalance, setAllowNegativeBalance] = useState(s.allowNegativeBalance);
  const [leaderboardShowBalances, setLeaderboardShowBalances] = useState(s.leaderboardShowBalances);
  const [enableKidTransfers, setEnableKidTransfers] = useState(s.enableKidTransfers);
  const [enableIouRequests, setEnableIouRequests] = useState(s.enableIouRequests);
  const [maxIouDebtDb, setMaxIouDebtDb] = useState(String(s.maxIouDebtDb ?? 25));
  const [enableCloudSnapshots, setEnableCloudSnapshots] = useState(s.enableCloudSnapshots);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(s.quietHoursEnabled !== false);
  const [quietHoursStart, setQuietHoursStart] = useState(s.quietHoursStart ?? '21:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState(s.quietHoursEnd ?? '07:00');
  const [fcmVapidKey, setFcmVapidKey] = useState(s.fcmVapidKey ?? '');

  // Add new kid
  const [newKidName, setNewKidName] = useState('');
  const [newKidAvatar, setNewKidAvatar] = useState(AVATAR_PRESETS[2]);

  // Backup JSON
  const [backupJson, setBackupJson] = useState('');
  const [busy, setBusy] = useState(false);

  // Kiosk Mode Parent PIN
  const [kioskPinInput, setKioskPinInput] = useState('');
  const [activeTab, setActiveTab] = useState<'general' | 'family' | 'devices' | 'backups'>('general');

  useEscapeKey(onClose);

  // Kid device pairing (Firebase Auth)
  const [pendingDevices, setPendingDevices] = useState<PendingDevice[]>([]);
  const [approvedDevices, setApprovedDevices] = useState<ApprovedKidDevice[]>([]);
  const [selectedKidForDevice, setSelectedKidForDevice] = useState<Record<string, string>>({});

  // Co-Parent access (Firebase Auth, owner-managed)
  const [parentAccess, setParentAccess] = useState<ParentAccessState>({
    ownerUid: null,
    currentUid: null,
    isOwner: false,
    pending: [],
    approved: []
  });

  useEffect(() => {
    if (!adapter.subscribeDevices) return;
    return adapter.subscribeDevices((pending, approved) => {
      setPendingDevices(pending);
      setApprovedDevices(approved);
    });
  }, [adapter]);

  useEffect(() => {
    if (!adapter.subscribeParents) return;
    return adapter.subscribeParents((state) => {
      setParentAccess(state);
    });
  }, [adapter]);

  const diag = adapter.getDiagnostics();

  const handleSaveSettings = async () => {
    setBusy(true);
    try {
      await adapter.updateSettings({
        familyName: familyName.trim() || 'My Family',
        roomIcon,
        accentColor,
        timeZone,
        bannerText: bannerText.trim(),
        bannerIcon,
        bannerStyle,
        allowNegativeBalance,
        leaderboardShowBalances,
        enableKidTransfers,
        enableIouRequests,
        maxIouDebtDb: Math.min(500, Math.max(0, parseInt(maxIouDebtDb, 10) || 25)),
        enableCloudSnapshots,
        quietHoursEnabled,
        quietHoursStart,
        quietHoursEnd,
        fcmVapidKey: fcmVapidKey.trim() || undefined
      });
      showToast('Room settings saved!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddKid = async () => {
    if (!newKidName.trim()) {
      showToast('Enter a name for the child.', 'error');
      return;
    }
    try {
      await adapter.addKid({
        name: newKidName,
        avatar: newKidAvatar,
        color: KID_COLOR_PRESETS[data.kidOrder.length % KID_COLOR_PRESETS.length]
      });
      setNewKidName('');
      showToast('Child profile added!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add kid', 'error');
    }
  };

  const copyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Invite link copied!');
    } catch {
      showToast(url);
    }
  };

  const handleExport = async () => {
    const json = await adapter.exportRoomJson();
    setBackupJson(json);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dadbucks-backup-${roomId.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported!');
  };

  const handleImport = async () => {
    if (!backupJson.trim()) {
      showToast('Paste backup JSON first.', 'error');
      return;
    }
    try {
      await adapter.importRoomJson(backupJson);
      showToast('Backup imported successfully!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON', 'error');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Room settings and backup"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title flex items-center gap-2">
            <Settings size={18} aria-hidden="true" /> Room Settings &amp; Backup
          </h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="settings-tabs" role="tablist" aria-label="Settings sections">
            {([
              ['general', 'General'],
              ['family', 'Family & Kiosk'],
              ['devices', 'Devices'],
              ['backups', 'Backups']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                className={`settings-tab ${activeTab === id ? 'active' : ''}`}
                onClick={() => setActiveTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'general' && (
          <>
          <div className="font-bold text-sm mb-2">Branding &amp; Theme</div>
          <div className="form-row-2">
            <div className="field">
              <label>Family Name</label>
              <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} />
            </div>
            <div className="field">
              <label>Time Zone</label>
              <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
                {!TIMEZONE_PRESETS.some((t) => t.value === timeZone) && (
                  <option value={timeZone}>{timeZone}</option>
                )}
                {TIMEZONE_PRESETS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Room Icon</label>
            <div className="picker-row">
              {ROOM_ICON_PRESETS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  className={`emoji-chip ${roomIcon === ic ? 'active' : ''}`}
                  onClick={() => setRoomIcon(ic)}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Accent Color</label>
            <div className="picker-row items-center">
              {ACCENT_PRESETS.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  className={`color-swatch ${accentColor === p.hex ? 'active' : ''}`}
                  style={{ background: p.hex }}
                  title={p.name}
                  onClick={() => setAccentColor(p.hex)}
                />
              ))}
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                aria-label="Custom accent color"
                style={{ width: 36, height: 32, padding: 0, border: 'none', background: 'none' }}
              />
            </div>
          </div>

          <hr className="divider" />
          <div className="font-bold text-sm mb-2">Live Announcement Banner</div>
          <div className="field">
            <input
              type="text"
              placeholder="Leave blank to hide announcement banner"
              value={bannerText}
              maxLength={120}
              onChange={(e) => setBannerText(e.target.value)}
            />
          </div>
          <div className="form-row-2">
            <div className="field">
              <label>Banner Icon</label>
              <select value={bannerIcon} onChange={(e) => setBannerIcon(e.target.value)}>
                <option value="✨">✨ Sparkle</option>
                <option value="🎉">🎉 Celebration</option>
                <option value="🔥">🔥 Streak</option>
                <option value="⭐">⭐ Star</option>
                <option value="📣">📣 Reminder</option>
              </select>
            </div>
            <div className="field">
              <label>Banner Color</label>
              <select
                value={bannerStyle}
                onChange={(e) => setBannerStyle(e.target.value as BannerStyle)}
              >
                <option value="emerald">Emerald</option>
                <option value="gold">Gold</option>
                <option value="blue">Blue</option>
                <option value="purple">Purple</option>
              </select>
            </div>
          </div>

          <hr className="divider" />
          <div className="font-bold text-sm mb-2">Family Rules &amp; Toggles</div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={allowNegativeBalance}
              onChange={(e) => setAllowNegativeBalance(e.target.checked)}
            />
            <span>Allow negative balances for fines/spends</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={leaderboardShowBalances}
              onChange={(e) => setLeaderboardShowBalances(e.target.checked)}
            />
            <span>Show sibling Dadbucks balances on Leaderboard (off = counts &amp; streaks only)</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={enableKidTransfers}
              onChange={(e) => setEnableKidTransfers(e.target.checked)}
            />
            <span>Allow Kid-to-Kid transfers (always require Parent approval)</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={enableIouRequests}
              onChange={(e) => setEnableIouRequests(e.target.checked)}
            />
            <span>Allow Parent IOU / borrow requests (require Parent approval)</span>
          </label>
          {enableIouRequests && (
            <div className="field" style={{ maxWidth: 240, marginTop: 6 }}>
              <label>Max IOU Debt Cap (DB)</label>
              <input
                type="number"
                min={0}
                max={500}
                step={5}
                value={maxIouDebtDb}
                onChange={(e) => setMaxIouDebtDb(e.target.value)}
              />
            </div>
          )}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={enableCloudSnapshots}
              onChange={(e) => setEnableCloudSnapshots(e.target.checked)}
            />
            <span>Enable automatic Cloud Snapshots (daily 3:00 AM on Blaze)</span>
          </label>

          <hr className="divider" />
          <div className="font-bold text-sm mb-2">Background Push &amp; Quiet Hours (Blaze FCM)</div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={quietHoursEnabled}
              onChange={(e) => setQuietHoursEnabled(e.target.checked)}
            />
            <span>Mute background Web Push during Quiet Hours</span>
          </label>
          {quietHoursEnabled && (
            <div className="form-row-2 mt-2">
              <div className="field">
                <label>Quiet Hours Start</label>
                <input
                  type="time"
                  value={quietHoursStart}
                  onChange={(e) => setQuietHoursStart(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Quiet Hours End</label>
                <input
                  type="time"
                  value={quietHoursEnd}
                  onChange={(e) => setQuietHoursEnd(e.target.value)}
                />
              </div>
            </div>
          )}
          <div className="field">
            <label>FCM Web Push VAPID Public Key (optional)</label>
            <input
              type="text"
              placeholder="Paste Firebase Console -> Cloud Messaging Web Push key"
              value={fcmVapidKey}
              onChange={(e) => setFcmVapidKey(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary btn-block mt-2"
            onClick={handleSaveSettings}
            disabled={busy}
          >
            <Save size={15} /> Save Room Settings
          </button>
          </>
          )}

          {activeTab === 'family' && (
          <>
          <div className="font-bold text-sm mb-2">Children &amp; Kid UI Mode</div>
          {data.kidOrder.map((id) => {
            const k = data.kids[id];
            if (!k) return null;
            const isJunior = k.uiMode === 'junior';
            return (
              <div key={id} className="list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="row-main items-center">
                  <div className="row-icon">{k.avatar}</div>
                  <div>
                    <div className="row-title">{k.name}</div>
                    <div className="row-meta">
                      {isJunior
                        ? 'Junior Mode (big icons + Read to Me)'
                        : 'Standard Mode (full stats & wallet)'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={`btn btn-sm ${isJunior ? 'btn-gold' : ''}`}
                    onClick={async () => {
                      await adapter.updateKidProfile(id, {
                        uiMode: isJunior ? 'standard' : 'junior'
                      });
                      showToast(
                        `${k.name} switched to ${isJunior ? 'Standard' : 'Junior'} Mode!`
                      );
                    }}
                  >
                    {isJunior ? 'Junior' : 'Standard'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${k.name}`}
                    onClick={() => adapter.removeKid(id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}

          <div className="card-subtle mt-2">
            <div className="font-bold text-xs mb-2">Add Another Child</div>
            <div className="field" style={{ marginBottom: 8 }}>
              <input
                type="text"
                placeholder="Child's name"
                value={newKidName}
                onChange={(e) => setNewKidName(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="picker-row">
                {AVATAR_PRESETS.slice(0, 6).map((av) => (
                  <button
                    key={av}
                    type="button"
                    className={`emoji-chip ${newKidAvatar === av ? 'active' : ''}`}
                    style={{ width: 32, height: 32, fontSize: '1rem' }}
                    onClick={() => setNewKidAvatar(av)}
                  >
                    {av}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleAddKid}>
                <Plus size={14} /> Add Kid
              </button>
            </div>
          </div>

          <hr className="divider" />
          <div className="font-bold text-sm mb-2">
            <Lock size={14} style={{ verticalAlign: 'text-bottom' }} /> Shared-Tablet / Family Kiosk Mode
          </div>
          <div className="card-subtle">
            <div className="text-xs text-muted mb-2">
              Great for a shared family iPad: kids tap their own avatar to check chores, and Parent
              Mode is locked behind a 4-digit PIN (auto-relocks after 2 minutes idle).
            </div>
            <div className="flex gap-2 items-center flex-wrap">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder={data.settings.kioskPinHash ? 'New 4-digit PIN' : 'Set 4-digit PIN'}
                value={kioskPinInput}
                onChange={(e) => setKioskPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                style={{ width: 140 }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  if (!isValidKioskPin(kioskPinInput)) {
                    showToast('Enter exactly 4 digits for the Parent PIN.', 'error');
                    return;
                  }
                  const pinHash = await hashKioskPin(kioskPinInput, roomId);
                  await adapter.updateSettings({ kioskPinHash: pinHash });
                  setKioskPinInput('');
                  showToast('Parent Kiosk PIN saved!');
                }}
              >
                {data.settings.kioskPinHash ? 'Update PIN' : 'Save PIN'}
              </button>
              {onLaunchKiosk && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onLaunchKiosk}>
                  Launch Family Kiosk
                </button>
              )}
            </div>
            <div className="text-xs text-muted mt-2">
              PIN status:{' '}
              <strong>
                {data.settings.kioskPinHash ? 'Protected (4-digit PIN set)' : 'Not set yet'}
              </strong>
            </div>
          </div>
          </>
          )}

          {activeTab === 'devices' && (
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
                              showToast(
                                err instanceof Error ? err.message : 'Revoke failed',
                                'error'
                              );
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
                  To invite a co-parent, share Room ID <strong>{roomId}</strong>. Have them sign in
                  with Google or Email under <strong>Parent Open</strong> and tap{' '}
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
                  No kid devices paired yet. On a kid&apos;s device, open the{' '}
                  <strong>Kid Device</strong> tab, enter Room ID <strong>{roomId}</strong>, and tap
                  Request Device Approval.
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
          )}

          {activeTab === 'backups' && (
          <>
          <div className="font-bold text-sm mb-2">Cloud Snapshots &amp; JSON Backup</div>
          <button
            type="button"
            className="btn btn-block mb-2"
            onClick={async () => {
              await adapter.saveCloudSnapshot(`Manual Backup (${new Date().toLocaleDateString()})`);
              showToast('Snapshot saved!');
            }}
          >
            📸 Save Snapshot Now
          </button>
          {snapshots.slice(0, 5).map((sn) => (
            <div key={sn.id} className="list-row">
              <div>
                <div className="row-title text-sm">{sn.label}</div>
                <div className="row-meta">
                  {sn.summary} · {new Date(sn.createdAt).toLocaleString()}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  await adapter.restoreCloudSnapshot(sn.id);
                  showToast('Snapshot restored!');
                }}
              >
                Restore
              </button>
            </div>
          ))}

          <div className="field mt-3">
            <label>JSON Export / Import</label>
            <textarea
              rows={3}
              placeholder="Paste Dadbucks JSON backup here to restore..."
              value={backupJson}
              onChange={(e) => setBackupJson(e.target.value)}
            />
          </div>
          <div className="form-row-2">
            <button type="button" className="btn btn-sm" onClick={handleExport}>
              <Download size={14} /> Export JSON
            </button>
            <button type="button" className="btn btn-sm" onClick={handleImport}>
              <Upload size={14} /> Import JSON
            </button>
          </div>

          <hr className="divider" />
          <div className="font-bold text-sm mb-2">Diagnostics</div>
          <div className="card-subtle text-xs">
            <div>Mode: <strong>{diag.mode}</strong></div>
            <div>Online: <strong>{diag.online ? 'Yes' : 'No'}</strong></div>
            <div>Auth: <strong>{diag.auth}</strong></div>
            <div>App Check: <strong>{diag.appCheck}</strong></div>
            <div>Queued offline writes: <strong>{diag.pendingQueueCount}</strong></div>
            {diag.lastError && <div style={{ color: 'var(--danger)' }}>Error: {diag.lastError}</div>}
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
