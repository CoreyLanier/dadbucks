import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  LogOut,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Trash2,
  UserPlus
} from 'lucide-react';
import { isFirebaseConfigured } from '../../config/firebase';
import {
  ACCENT_PRESETS,
  AVATAR_PRESETS,
  KID_COLOR_PRESETS,
  ROOM_ICON_PRESETS,
  TIMEZONE_PRESETS,
  getBrowserTimeZone
} from '../../data/starterTemplates';
import { sanitizeRoomId } from '../../engine/normalize';
import type { CreateRoomInput } from '../../services/dataAdapter';
import type { SessionState } from '../../types/dadbucks';

interface ParentUser {
  uid: string;
  email: string | null;
}

interface AuthGateProps {
  onStartDemo: () => void;
  onOpenRoomAsParent: (roomId: string) => Promise<void>;
  onCreateRoom: (input: CreateRoomInput) => Promise<void>;
  onRequestCoParent: (
    roomId: string,
    label: string,
    onApproved: (session: SessionState) => void,
    onError: (msg: string) => void
  ) => Promise<() => void>;
  onCancelCoParentRequest?: (roomId: string) => Promise<void>;
  onParentApproved: (session: SessionState) => void;
  onRequestKidDevice: (
    roomId: string,
    label: string,
    onApproved: (session: SessionState) => void,
    onError: (msg: string) => void
  ) => Promise<() => void>;
  onKidApproved: (session: SessionState) => void;
  onWatchParentAuth: (cb: (user: ParentUser | null) => void) => () => void;
  onSignInGoogle: () => Promise<ParentUser>;
  onSignInEmail: (email: string, password: string) => Promise<ParentUser>;
  onCreateEmailAccount: (email: string, password: string) => Promise<ParentUser>;
  onSignOutParent: () => Promise<void>;
}

interface DraftKid {
  key: string;
  name: string;
  avatar: string;
  color: string;
}

export function AuthGate({
  onStartDemo,
  onOpenRoomAsParent,
  onCreateRoom,
  onRequestCoParent,
  onCancelCoParentRequest,
  onParentApproved,
  onRequestKidDevice,
  onKidApproved,
  onWatchParentAuth,
  onSignInGoogle,
  onSignInEmail,
  onCreateEmailAccount,
  onSignOutParent
}: AuthGateProps) {
  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialRoomParam = initialParams?.get('room') ?? '';
  const initialTabParam = initialParams?.get('tab') ?? '';
  const fbReady = isFirebaseConfigured();

  const [parentUser, setParentUser] = useState<ParentUser | null>(null);
  const [tab, setTab] = useState<'join' | 'create' | 'kid'>(
    initialTabParam === 'kid' ? 'kid' : 'join'
  );
  const [roomId, setRoomId] = useState(initialRoomParam.toUpperCase());
  const [email, setEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [deviceLabel, setDeviceLabel] = useState('');
  const [waitingApproval, setWaitingApproval] = useState(false);
  const unsubPairingRef = useRef<(() => void) | null>(null);

  const [coParentMode, setCoParentMode] = useState(initialTabParam === 'coparent');
  const [coParentLabel, setCoParentLabel] = useState('');
  const [waitingCoParentApproval, setWaitingCoParentApproval] = useState(false);
  const [suggestCoParent, setSuggestCoParent] = useState(false);
  const unsubCoParentRef = useRef<(() => void) | null>(null);

  const [familyName, setFamilyName] = useState('My Family');
  const [roomIcon, setRoomIcon] = useState('💵');
  const [accentColor, setAccentColor] = useState('#10b981');
  const [timeZone, setTimeZone] = useState(getBrowserTimeZone());
  const [includeStarterPack, setIncludeStarterPack] = useState(true);
  const [kids, setKids] = useState<DraftKid[]>([
    { key: 'k1', name: '', avatar: AVATAR_PRESETS[0], color: KID_COLOR_PRESETS[0] }
  ]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return onWatchParentAuth((u) => setParentUser(u));
  }, [onWatchParentAuth]);

  useEffect(() => {
    return () => {
      if (unsubPairingRef.current) unsubPairingRef.current();
      if (unsubCoParentRef.current) unsubCoParentRef.current();
    };
  }, []);

  const addKidRow = () => {
    if (kids.length >= 6) return;
    const idx = kids.length;
    setKids((prev) => [
      ...prev,
      {
        key: `k_${Date.now()}_${idx}`,
        name: '',
        avatar: AVATAR_PRESETS[idx % AVATAR_PRESETS.length],
        color: KID_COLOR_PRESETS[idx % KID_COLOR_PRESETS.length]
      }
    ]);
  };

  const updateKid = (key: string, patch: Partial<DraftKid>) => {
    setKids((prev) => prev.map((k) => (k.key === key ? { ...k, ...patch } : k)));
  };

  const removeKid = (key: string) => {
    if (kids.length <= 1) return;
    setKids((prev) => prev.filter((k) => k.key !== key));
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const user = await onSignInGoogle();
      setParentUser(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user =
        emailMode === 'signin'
          ? await onSignInEmail(email, authPassword)
          : await onCreateEmailAccount(email, authPassword);
      setParentUser(user);
      setAuthPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const stopCoParentWatch = () => {
    if (unsubCoParentRef.current) {
      unsubCoParentRef.current();
      unsubCoParentRef.current = null;
    }
    setWaitingCoParentApproval(false);
  };

  const handleSignOut = async () => {
    setError(null);
    stopCoParentWatch();
    setSuggestCoParent(false);
    await onSignOutParent();
    setParentUser(null);
  };

  const handleCancelCoParent = async () => {
    stopCoParentWatch();
    if (onCancelCoParentRequest && sanitizeRoomId(roomId).length >= 3) {
      await onCancelCoParentRequest(sanitizeRoomId(roomId));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuggestCoParent(false);
    setBusy(true);
    try {
      if (tab === 'join') {
        if (coParentMode) {
          stopCoParentWatch();
          const defaultLabel = parentUser?.email ? parentUser.email.split('@')[0] : 'Co-Parent';
          const unsub = await onRequestCoParent(
            sanitizeRoomId(roomId),
            coParentLabel.trim() || defaultLabel,
            (session) => {
              setWaitingCoParentApproval(false);
              onParentApproved(session);
            },
            (msg) => {
              setWaitingCoParentApproval(false);
              setError(msg);
            }
          );
          unsubCoParentRef.current = unsub;
          setWaitingCoParentApproval(true);
        } else {
          try {
            await onOpenRoomAsParent(sanitizeRoomId(roomId));
          } catch (openErr) {
            const msg = openErr instanceof Error ? openErr.message : String(openErr);
            if (/does not have parent access|does not own/i.test(msg)) {
              setSuggestCoParent(true);
            }
            throw openErr;
          }
        }
      } else if (tab === 'kid') {
        if (unsubPairingRef.current) unsubPairingRef.current();
        const unsub = await onRequestKidDevice(
          sanitizeRoomId(roomId),
          deviceLabel.trim() || 'Kid device',
          (session) => {
            setWaitingApproval(false);
            onKidApproved(session);
          },
          (msg) => {
            setWaitingApproval(false);
            setError(msg);
          }
        );
        unsubPairingRef.current = unsub;
        setWaitingApproval(true);
      } else {
        if (kids.some((k) => !k.name.trim())) {
          throw new Error('Please enter a name for each child.');
        }
        await onCreateRoom({
          roomId: sanitizeRoomId(roomId),
          familyName,
          roomIcon,
          accentColor,
          timeZone,
          kids: kids.map(({ name, avatar, color }) => ({
            name,
            avatar,
            color
          })),
          includeStarterPack
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <section className="auth-showcase" aria-label="About Dadbucks">
          <div className="banknote-card banknote-mini" aria-hidden="true">
            <div className="banknote-top">
              <span className="banknote-seal">
                <ShieldCheck size={13} /> Dadbucks Mint
              </span>
              <span className="banknote-serial">EST. FAMILY</span>
            </div>
            <div className="banknote-balance-wrap">
              <span className="banknote-label">Sample Vault Balance</span>
              <div className="hero-amount">25 DB</div>
            </div>
            <div className="banknote-pills">
              <span className="banknote-pill gold">+6 DB this week</span>
              <span className="banknote-pill">5-day streak</span>
            </div>
          </div>
          <h1 className="auth-headline">Family allowance, minus the spreadsheets.</h1>
          <p className="auth-lead">
            Track chores, deadlines, streaks, and curated family rewards in one crisp place for parents and kids.
          </p>
          <div className="auth-perks">
            <div className="auth-perk">
              <span className="auth-perk-icon">
                <CheckCircle2 size={16} />
              </span>
              One-tap parent approval inbox &amp; live ledger
            </div>
            <div className="auth-perk">
              <span className="auth-perk-icon">
                <Ticket size={16} />
              </span>
              Curated reward tickets &amp; savings goals
            </div>
            <div className="auth-perk">
              <span className="auth-perk-icon">
                <ShieldCheck size={16} />
              </span>
              Verified parent sign-in, co-parents &amp; approved kid devices
            </div>
          </div>
        </section>

        <div className="auth-card">
          <div className="auth-brand">
            <div className="auth-brand-icon" aria-hidden="true">💵</div>
            <div>
              <h2 className="auth-title">Dadbucks</h2>
              <p className="auth-sub">Sign in or launch a family room</p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-gold btn-block mb-3"
            onClick={onStartDemo}
          >
            <Sparkles size={17} aria-hidden="true" />
            Try Interactive Demo (Parent + Kids)
          </button>

        {!fbReady && (
          <div className="hint-box">
            <strong>Firebase not connected yet:</strong> Try the interactive demo above to explore
            every feature immediately, or paste your new Firebase config in{' '}
            <code>src/config/firebase.ts</code> to enable multi-device sync.
          </div>
        )}

        <div className="seg-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'join'}
            className={`seg-tab ${tab === 'join' ? 'active' : ''}`}
            onClick={() => {
              setTab('join');
              setWaitingApproval(false);
              setSuggestCoParent(false);
              setError(null);
            }}
          >
            Parent Open
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            className={`seg-tab ${tab === 'create' ? 'active' : ''}`}
            onClick={() => {
              setTab('create');
              setWaitingApproval(false);
              stopCoParentWatch();
              setSuggestCoParent(false);
              setError(null);
            }}
          >
            Create Room
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'kid'}
            className={`seg-tab ${tab === 'kid' ? 'active' : ''}`}
            onClick={() => {
              setTab('kid');
              stopCoParentWatch();
              setSuggestCoParent(false);
              setError(null);
            }}
          >
            Kid Device
          </button>
        </div>

        {tab !== 'kid' && !parentUser ? (
          <div>
            <p className="text-sm text-muted mb-2">
              Parents sign in with Google or Email so room ownership is verified by Firebase Auth.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-block mb-3"
              onClick={handleGoogleSignIn}
              disabled={busy}
            >
              Continue with Google
            </button>
            <hr className="divider" />
            <form onSubmit={handleEmailAuth}>
              <div className="field">
                <label htmlFor="parentEmail">Email</label>
                <input
                  id="parentEmail"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="parentAuthPw">Password</label>
                <input
                  id="parentAuthPw"
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  minLength={6}
                  required
                />
              </div>
              {error && <div className="err-box">{error}</div>}
              <button type="submit" className="btn btn-block" disabled={busy}>
                {busy
                  ? 'Please wait...'
                  : emailMode === 'signin'
                    ? 'Sign In with Email'
                    : 'Create Parent Account'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-block mt-2"
                onClick={() => {
                  setEmailMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                  setError(null);
                }}
              >
                {emailMode === 'signin'
                  ? 'Need an account? Create one'
                  : 'Already have an account? Sign in'}
              </button>
            </form>
          </div>
        ) : (
        <form onSubmit={handleSubmit}>
          {tab !== 'kid' && parentUser && (
            <div className="hint-box flex items-center justify-between gap-2 mb-3">
              <span className="text-xs">
                Signed in as <strong>{parentUser.email || 'Parent account'}</strong>
              </span>
              <button type="button" className="btn btn-sm" onClick={handleSignOut}>
                <LogOut size={13} /> Sign out
              </button>
            </div>
          )}

          <div className="field">
            <label htmlFor="authRoomId">Room ID</label>
            <input
              id="authRoomId"
              type="text"
              placeholder="e.g. LANIER2026"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value.toUpperCase())}
              autoComplete="off"
              required
            />
          </div>

          {tab === 'join' ? (
            <div className="mb-3">
              {!coParentMode ? (
                <>
                  <div className="text-xs text-muted mb-2">
                    Opens your family room using your verified parent account.
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      setCoParentMode(true);
                      setSuggestCoParent(false);
                      setError(null);
                    }}
                  >
                    <UserPlus size={14} aria-hidden="true" /> Joining a partner&apos;s room? Request Co-Parent Access
                  </button>
                </>
              ) : (
                <div className="card-subtle">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-bold text-xs">Co-Parent Access Request</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => {
                        stopCoParentWatch();
                        setCoParentMode(false);
                        setError(null);
                      }}
                    >
                      Back to Open
                    </button>
                  </div>
                  <div className="field" style={{ marginBottom: 8 }}>
                    <label htmlFor="coParentLabel">Your Name (shown to room owner)</label>
                    <input
                      id="coParentLabel"
                      type="text"
                      placeholder="e.g. Mom"
                      maxLength={60}
                      value={coParentLabel}
                      onChange={(e) => setCoParentLabel(e.target.value)}
                    />
                  </div>
                  {waitingCoParentApproval ? (
                    <div className="hint-box mt-2">
                      <UserPlus size={14} style={{ verticalAlign: 'text-bottom' }} />{' '}
                      <strong>Waiting for room owner approval...</strong> Ask the room owner to open{' '}
                      <strong>Room Settings → Co-Parents</strong> and tap Approve for{' '}
                      <strong>{coParentLabel.trim() || parentUser?.email || 'your account'}</strong>.
                      <div className="mt-2">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={handleCancelCoParent}
                        >
                          Cancel Request
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-muted">
                      The room owner approves co-parents once from Room Settings. Once approved, you
                      will enter the room automatically.
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : tab === 'kid' ? (
            <div className="field">
              <label htmlFor="kidDeviceLabel">Device Name</label>
              <input
                id="kidDeviceLabel"
                type="text"
                placeholder="e.g. Maya's iPad"
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                required
              />
              {waitingApproval ? (
                <div className="hint-box mt-2">
                  <Smartphone size={14} style={{ verticalAlign: 'text-bottom' }} />{' '}
                  <strong>Waiting for parent approval...</strong> Ask a parent to open{' '}
                  <strong>Room Settings → Kid Devices</strong> and tap Approve for{' '}
                  <strong>{deviceLabel || 'this device'}</strong>.
                </div>
              ) : (
                <div className="text-xs text-muted mt-2">
                  For security, kids never enter a room password. A parent approves this device once
                  from Room Settings.
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor="createFamilyName">Family Name</label>
                <input
                  id="createFamilyName"
                  type="text"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="e.g. Lanier Family"
                  required
                />
              </div>

              <div className="field">
                <label>Room Icon</label>
                <div className="picker-row">
                  {ROOM_ICON_PRESETS.map((icon) => (
                    <button
                      key={icon}
                      type="button"
                      className={`emoji-chip ${roomIcon === icon ? 'active' : ''}`}
                      onClick={() => setRoomIcon(icon)}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label>Accent Color</label>
                  <div className="picker-row">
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
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="createTz">Time Zone</label>
                  <select
                    id="createTz"
                    value={timeZone}
                    onChange={(e) => setTimeZone(e.target.value)}
                  >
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

              <hr className="divider" />
              <div className="flex items-center justify-between mb-2">
                <strong className="text-sm">Children</strong>
                {kids.length < 6 && (
                  <button type="button" className="btn btn-sm" onClick={addKidRow}>
                    <Plus size={14} /> Add Kid
                  </button>
                )}
              </div>

              {kids.map((kid, idx) => (
                <div key={kid.key} className="card-subtle mb-2">
                  <div className="field" style={{ marginBottom: 6 }}>
                    <label>Kid {idx + 1} Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Maya"
                      value={kid.name}
                      onChange={(e) => updateKid(kid.key, { name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="picker-row">
                      {AVATAR_PRESETS.slice(0, 8).map((av) => (
                        <button
                          key={av}
                          type="button"
                          className={`emoji-chip ${kid.avatar === av ? 'active' : ''}`}
                          style={{ width: 32, height: 32, fontSize: '1rem' }}
                          onClick={() => updateKid(kid.key, { avatar: av })}
                        >
                          {av}
                        </button>
                      ))}
                    </div>
                    {kids.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Remove child"
                        onClick={() => removeKid(kid.key)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <label className="checkbox-row mt-2">
                <input
                  type="checkbox"
                  checked={includeStarterPack}
                  onChange={(e) => setIncludeStarterPack(e.target.checked)}
                />
                <span>
                  Include <strong>Starter Chores &amp; Rewards Pack</strong> (curated privileges,
                  screen time, outings + steep Cash Out example)
                </span>
              </label>
            </>
          )}

          {error && (
            <div className="err-box">
              <div>{error}</div>
              {suggestCoParent && tab === 'join' && !coParentMode && (
                <button
                  type="button"
                  className="btn btn-sm mt-2"
                  onClick={() => {
                    setCoParentMode(true);
                    setSuggestCoParent(false);
                    setError(null);
                  }}
                >
                  <UserPlus size={14} aria-hidden="true" /> Request Co-Parent Access instead
                </button>
              )}
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy
              ? 'Please wait...'
              : tab === 'join'
                ? coParentMode
                  ? waitingCoParentApproval
                    ? 'Waiting for Approval...'
                    : 'Request Co-Parent Access'
                  : 'Open Family Room'
                : tab === 'kid'
                  ? waitingApproval
                    ? 'Resend Request'
                    : 'Request Device Approval'
                  : 'Create Family Room'}
          </button>
        </form>
        )}
        </div>
      </div>
    </div>
  );
}
