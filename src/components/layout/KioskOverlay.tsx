import { useEffect, useState } from 'react';
import { Delete, Flame, Lock, LogOut, X } from 'lucide-react';
import { formatDb } from '../../engine/normalize';
import { computeKidBalances } from '../../engine/balances';
import { verifyKioskPin } from '../../utils/pin';
import { useEscapeKey } from '../../utils/useEscapeKey';
import type { RoomData } from '../../types/dadbucks';

interface KioskOverlayProps {
  roomId: string;
  data: RoomData;
  onSelectKid: (kidId: string) => void;
  onUnlockParent: () => void;
  onExitKiosk: () => void;
}

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

export function KioskOverlay({
  roomId,
  data,
  onSelectKid,
  onUnlockParent,
  onExitKiosk
}: KioskOverlayProps) {
  const [pinOpen, setPinOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());

  useEscapeKey(() => setPinOpen(false), pinOpen);

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const isLockedOut = lockedUntil > nowMs;
  const lockoutSec = Math.max(0, Math.ceil((lockedUntil - nowMs) / 1000));

  const handleDigit = async (digit: string) => {
    if (isLockedOut || pin.length >= 4) return;
    setError(null);
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      const ok = await verifyKioskPin(next, roomId, data.settings.kioskPinHash);
      if (ok) {
        setPin('');
        setAttempts(0);
        setPinOpen(false);
        onUnlockParent();
      } else {
        const nextAttempts = attempts + 1;
        setAttempts(nextAttempts);
        setPin('');
        if (nextAttempts >= MAX_PIN_ATTEMPTS) {
          setLockedUntil(Date.now() + LOCKOUT_MS);
          setAttempts(0);
          setError('Too many tries. Wait 30 seconds.');
        } else {
          setError(`Wrong PIN (${MAX_PIN_ATTEMPTS - nextAttempts} tries left)`);
        }
      }
    }
  };

  const handleParentClick = () => {
    if (!data.settings.kioskPinHash) {
      onUnlockParent();
      return;
    }
    setPin('');
    setError(null);
    setPinOpen(true);
  };

  return (
    <div className="kiosk-screen">
      <header className="kiosk-header">
        <div className="flex items-center gap-2">
          <div className="topbar-logo">{data.settings.roomIcon}</div>
          <div>
            <div className="topbar-title">{data.settings.familyName}</div>
            <div className="text-xs text-muted">Family Kiosk · Tap your profile!</div>
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-sm" onClick={handleParentClick}>
            <Lock size={14} aria-hidden="true" /> Parent
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Exit kiosk"
            title="Exit Kiosk"
            onClick={onExitKiosk}
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main className="kiosk-body">
        <h1 className="kiosk-headline">Who&apos;s checking in?</h1>
        <p className="kiosk-sub">Tap your face to see your chores, checklists, and Dadbucks.</p>

        <div className="kiosk-grid">
          {data.kidOrder.map((kidId) => {
            const kid = data.kids[kidId];
            if (!kid) return null;
            const bal = computeKidBalances(data, kidId, Date.now(), data.settings.timeZone);
            return (
              <button
                key={kidId}
                type="button"
                className="kiosk-card"
                style={{ borderColor: kid.color }}
                onClick={() => onSelectKid(kidId)}
              >
                <div className="kiosk-avatar" style={{ background: `${kid.color}22` }}>
                  <span aria-hidden="true">{kid.avatar}</span>
                </div>
                <div className="kiosk-name">{kid.name}</div>
                <div className="flex items-center justify-center gap-2 flex-wrap mt-2">
                  <span className="pill pill-emerald db-mono">{formatDb(bal.availableDb)}</span>
                  <span className="pill pill-gold">
                    <Flame size={12} aria-hidden="true" /> {kid.streakCurrent}d
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </main>

      {pinOpen && (
        <div className="modal-backdrop" onClick={() => setPinOpen(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Enter Parent PIN"
            style={{ maxWidth: 340 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <Lock size={17} aria-hidden="true" /> Parent PIN
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setPinOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              <div className="pin-dots" aria-label={`${pin.length} of 4 digits entered`}>
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={`pin-dot ${i < pin.length ? 'filled' : ''}`} />
                ))}
              </div>
              {error && <div className="err-box mt-2">{error}</div>}
              {isLockedOut && (
                <div className="text-xs text-muted mb-2">Locked for {lockoutSec}s</div>
              )}
              <div className="pin-pad">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="pin-key"
                    disabled={isLockedOut}
                    onClick={() => handleDigit(d)}
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  className="pin-key pin-key-muted"
                  onClick={() => setPin('')}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className="pin-key"
                  disabled={isLockedOut}
                  onClick={() => handleDigit('0')}
                >
                  0
                </button>
                <button
                  type="button"
                  className="pin-key pin-key-muted"
                  aria-label="Backspace"
                  onClick={() => setPin((p) => p.slice(0, -1))}
                >
                  <Delete size={18} />
                </button>
              </div>
              <p className="text-xs text-muted mt-3">
                Auto-returns to Kid Switcher after 2 minutes idle.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
