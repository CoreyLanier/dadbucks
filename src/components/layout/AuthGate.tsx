import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LogOut, Smartphone, Sparkles, UserPlus } from 'lucide-react';
import { isFirebaseConfigured } from '../../config/firebase';
import {
  AVATAR_PRESETS,
  KID_COLOR_PRESETS,
  getBrowserTimeZone
} from '../../data/starterTemplates';
import { sanitizeRoomId } from '../../engine/normalize';
import type { CreateRoomInput } from '../../services/dataAdapter';
import type { SessionState } from '../../types/dadbucks';
import { AuthShowcaseSection } from './auth/AuthShowcaseSection';
import { CreateRoomWizardFields, type DraftKid } from './auth/CreateRoomWizardFields';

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
  const [includeStarterQuest, setIncludeStarterQuest] = useState(true);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [kids, setKids] = useState<DraftKid[]>([
    {
      key: 'k1',
      name: '',
      avatar: AVATAR_PRESETS[0],
      color: KID_COLOR_PRESETS[0],
      uiMode: 'standard'
    }
  ]);

  const generateFriendlyRoomCode = () => {
    const base =
      (familyName || 'FAMILY')
        .replace(/[^A-Za-z]/g, '')
        .toUpperCase()
        .slice(0, 6) || 'FAMILY';
    const suffix = String(Math.floor(100 + Math.random() * 900));
    setRoomId(`${base}${suffix}`);
  };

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
        color: KID_COLOR_PRESETS[idx % KID_COLOR_PRESETS.length],
        uiMode: idx >= 1 ? 'junior' : 'standard'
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
        if (wizardStep < 3) {
          if (wizardStep === 1 && sanitizeRoomId(roomId).length < 3) {
            throw new Error('Room ID must be at least 3 letters or numbers.');
          }
          if (wizardStep === 2 && kids.some((k) => !k.name.trim())) {
            throw new Error('Please enter a name for each child.');
          }
          setWizardStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : 3));
          return;
        }
        if (kids.some((k) => !k.name.trim())) {
          throw new Error('Please enter a name for each child.');
        }
        await onCreateRoom({
          roomId: sanitizeRoomId(roomId),
          familyName,
          roomIcon,
          accentColor,
          timeZone,
          kids: kids.map(({ name, avatar, color, uiMode }) => ({
            name,
            avatar,
            color,
            uiMode
          })),
          includeStarterPack,
          includeStarterQuest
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
        <AuthShowcaseSection />

        <div className="auth-card">
          <div className="auth-brand">
            <div className="auth-brand-icon" aria-hidden="true">
              💵
            </div>
            <div>
              <h2 className="auth-title">Dadbucks</h2>
              <p className="auth-sub">Sign in or launch a family room</p>
            </div>
          </div>

          <button type="button" className="btn btn-gold btn-block mb-3" onClick={onStartDemo}>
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

              {tab !== 'create' && (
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
              )}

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
                        <UserPlus size={14} aria-hidden="true" /> Joining a partner&apos;s room?
                        Request Co-Parent Access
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
                          <strong>Waiting for room owner approval...</strong> Ask the room owner to
                          open <strong>Room Settings → Co-Parents</strong> and tap Approve for{' '}
                          <strong>
                            {coParentLabel.trim() || parentUser?.email || 'your account'}
                          </strong>
                          .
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
                          The room owner approves co-parents once from Room Settings. Once approved,
                          you will enter the room automatically.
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
                      For security, kids never enter a room password. A parent approves this device
                      once from Room Settings.
                    </div>
                  )}
                </div>
              ) : (
                <CreateRoomWizardFields
                  wizardStep={wizardStep}
                  roomId={roomId}
                  familyName={familyName}
                  roomIcon={roomIcon}
                  accentColor={accentColor}
                  timeZone={timeZone}
                  kids={kids}
                  includeStarterPack={includeStarterPack}
                  includeStarterQuest={includeStarterQuest}
                  onChangeRoomId={setRoomId}
                  onGenerateRoomCode={generateFriendlyRoomCode}
                  onChangeFamilyName={setFamilyName}
                  onChangeRoomIcon={setRoomIcon}
                  onChangeAccentColor={setAccentColor}
                  onChangeTimeZone={setTimeZone}
                  onAddKidRow={addKidRow}
                  onUpdateKid={updateKid}
                  onRemoveKid={removeKid}
                  onChangeIncludeStarterPack={setIncludeStarterPack}
                  onChangeIncludeStarterQuest={setIncludeStarterQuest}
                />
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

              {tab === 'create' ? (
                <div className="flex gap-2 mt-3">
                  {wizardStep > 1 && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setError(null);
                        setWizardStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : 1));
                      }}
                    >
                      Back
                    </button>
                  )}
                  {wizardStep < 3 ? (
                    <button
                      key="wizard-next"
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        setError(null);
                        if (wizardStep === 1 && sanitizeRoomId(roomId).length < 3) {
                          setError('Room ID must be at least 3 letters or numbers.');
                          return;
                        }
                        if (wizardStep === 2 && kids.some((k) => !k.name.trim())) {
                          setError('Please enter a name for each child.');
                          return;
                        }
                        setWizardStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : 3));
                      }}
                    >
                      Next Step
                    </button>
                  ) : (
                    <button
                      key="wizard-submit"
                      type="submit"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      disabled={busy}
                    >
                      {busy ? 'Creating...' : 'Create Family Room'}
                    </button>
                  )}
                </div>
              ) : (
                <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                  {busy
                    ? 'Please wait...'
                    : tab === 'join'
                      ? coParentMode
                        ? waitingCoParentApproval
                          ? 'Waiting for Approval...'
                          : 'Request Co-Parent Access'
                        : 'Open Family Room'
                      : waitingApproval
                        ? 'Resend Request'
                        : 'Request Device Approval'}
                </button>
              )}
            </form>
          )}
        </div>
        <div
          className="text-center text-xs text-muted"
          style={{ marginTop: 12, opacity: 0.7 }}
        >
          v{__APP_VERSION__} · {__APP_COMMIT__}
        </div>
      </div>
    </div>
  );
}
