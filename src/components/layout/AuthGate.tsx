import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Plus, Sparkles, Trash2 } from 'lucide-react';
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

interface AuthGateProps {
  onStartDemo: () => void;
  onJoinRoom: (roomId: string, password: string) => Promise<void>;
  onCreateRoom: (input: CreateRoomInput) => Promise<void>;
}

interface DraftKid {
  key: string;
  name: string;
  avatar: string;
  color: string;
  password: string;
}

export function AuthGate({ onStartDemo, onJoinRoom, onCreateRoom }: AuthGateProps) {
  const initialRoomParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('room') ?? ''
      : '';
  const fbReady = isFirebaseConfigured();

  const [tab, setTab] = useState<'join' | 'create'>('join');
  const [roomId, setRoomId] = useState(initialRoomParam.toUpperCase());
  const [joinPassword, setJoinPassword] = useState('');
  const [showJoinPw, setShowJoinPw] = useState(false);

  const [familyName, setFamilyName] = useState('My Family');
  const [roomIcon, setRoomIcon] = useState('💵');
  const [accentColor, setAccentColor] = useState('#10b981');
  const [timeZone, setTimeZone] = useState(getBrowserTimeZone());
  const [adultPassword, setAdultPassword] = useState('');
  const [showAdultPw, setShowAdultPw] = useState(false);
  const [includeStarterPack, setIncludeStarterPack] = useState(true);
  const [kids, setKids] = useState<DraftKid[]>([
    { key: 'k1', name: '', avatar: AVATAR_PRESETS[0], color: KID_COLOR_PRESETS[0], password: '' }
  ]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        password: ''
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (tab === 'join') {
        await onJoinRoom(sanitizeRoomId(roomId), joinPassword);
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
          adultPassword,
          kids: kids.map(({ name, avatar, color, password }) => ({
            name,
            avatar,
            color,
            password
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
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-brand-icon">💵</div>
          <h1 className="auth-title">Dadbucks</h1>
          <p className="auth-sub">Chores, deadlines, streaks &amp; curated family rewards</p>
        </div>

        <button
          type="button"
          className="btn btn-gold btn-block mb-3"
          onClick={onStartDemo}
        >
          <Sparkles size={18} />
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
              setError(null);
            }}
          >
            Join Family Room
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            className={`seg-tab ${tab === 'create' ? 'active' : ''}`}
            onClick={() => {
              setTab('create');
              setError(null);
            }}
          >
            Create New Room
          </button>
        </div>

        <form onSubmit={handleSubmit}>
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
            <div className="field">
              <label htmlFor="joinPassword">Your Password (Parent or Kid)</label>
              <div className="pass-wrap">
                <input
                  id="joinPassword"
                  type={showJoinPw ? 'text' : 'password'}
                  placeholder="Enter your unique password"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="pass-toggle"
                  onClick={() => setShowJoinPw((v) => !v)}
                  aria-label="Toggle password visibility"
                >
                  {showJoinPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <div className="text-xs text-muted mt-2">
                Each kid has their own password and logs directly into only their profile.
              </div>
            </div>
          ) : (
            <>
              <div className="form-row-2">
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
                  <label htmlFor="createAdultPw">Parent Password</label>
                  <div className="pass-wrap">
                    <input
                      id="createAdultPw"
                      type={showAdultPw ? 'text' : 'password'}
                      value={adultPassword}
                      onChange={(e) => setAdultPassword(e.target.value)}
                      placeholder="Min 4 chars"
                      required
                    />
                    <button
                      type="button"
                      className="pass-toggle"
                      onClick={() => setShowAdultPw((v) => !v)}
                    >
                      {showAdultPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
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
                <strong className="text-sm">Children &amp; Individual Passwords</strong>
                {kids.length < 6 && (
                  <button type="button" className="btn btn-sm" onClick={addKidRow}>
                    <Plus size={14} /> Add Kid
                  </button>
                )}
              </div>

              {kids.map((kid, idx) => (
                <div key={kid.key} className="card-subtle mb-2">
                  <div className="form-row-2">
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
                    <div className="field" style={{ marginBottom: 6 }}>
                      <label>Unique Password</label>
                      <input
                        type="password"
                        placeholder="Min 4 chars"
                        value={kid.password}
                        onChange={(e) => updateKid(kid.key, { password: e.target.value })}
                        required
                      />
                    </div>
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

          {error && <div className="err-box">{error}</div>}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy
              ? 'Please wait...'
              : tab === 'join'
                ? 'Unlock Room'
                : 'Create Family Room'}
          </button>
        </form>
      </div>
    </div>
  );
}
