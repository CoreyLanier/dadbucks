import { useState } from 'react';
import { Save } from 'lucide-react';
import {
  ACCENT_PRESETS,
  ROOM_ICON_PRESETS,
  TIMEZONE_PRESETS
} from '../../../data/starterTemplates';
import type { RoomDataAdapter } from '../../../services/dataAdapter';
import type { BannerStyle, RoomSettings } from '../../../types/dadbucks';
import { useToast } from '../../../context/ToastContext';

interface SettingsGeneralTabProps {
  settings: RoomSettings;
  adapter: RoomDataAdapter;
}

export function SettingsGeneralTab({ settings: s, adapter }: SettingsGeneralTabProps) {
  const { showToast } = useToast();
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
  const [busy, setBusy] = useState(false);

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

  return (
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
              aria-label={`Select room icon ${ic}`}
              aria-pressed={roomIcon === ic}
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
              aria-label={`Select ${p.name} accent color`}
              aria-pressed={accentColor === p.hex}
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
            style={{ width: 40, height: 36, padding: 0, border: 'none', background: 'none' }}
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
  );
}
