import { Plus, Trash2 } from 'lucide-react';
import {
  ACCENT_PRESETS,
  AVATAR_PRESETS,
  ROOM_ICON_PRESETS,
  TIMEZONE_PRESETS
} from '../../../data/starterTemplates';
import { sanitizeRoomId } from '../../../engine/normalize';
import type { KidUiMode } from '../../../types/dadbucks';

export interface DraftKid {
  key: string;
  name: string;
  avatar: string;
  color: string;
  uiMode: KidUiMode;
}

interface CreateRoomWizardFieldsProps {
  wizardStep: 1 | 2 | 3;
  roomId: string;
  familyName: string;
  roomIcon: string;
  accentColor: string;
  timeZone: string;
  kids: DraftKid[];
  includeStarterPack: boolean;
  includeStarterQuest: boolean;
  onChangeRoomId: (val: string) => void;
  onGenerateRoomCode: () => void;
  onChangeFamilyName: (val: string) => void;
  onChangeRoomIcon: (val: string) => void;
  onChangeAccentColor: (val: string) => void;
  onChangeTimeZone: (val: string) => void;
  onAddKidRow: () => void;
  onUpdateKid: (key: string, patch: Partial<DraftKid>) => void;
  onRemoveKid: (key: string) => void;
  onChangeIncludeStarterPack: (val: boolean) => void;
  onChangeIncludeStarterQuest: (val: boolean) => void;
}

export function CreateRoomWizardFields({
  wizardStep,
  roomId,
  familyName,
  roomIcon,
  accentColor,
  timeZone,
  kids,
  includeStarterPack,
  includeStarterQuest,
  onChangeRoomId,
  onGenerateRoomCode,
  onChangeFamilyName,
  onChangeRoomIcon,
  onChangeAccentColor,
  onChangeTimeZone,
  onAddKidRow,
  onUpdateKid,
  onRemoveKid,
  onChangeIncludeStarterPack,
  onChangeIncludeStarterQuest
}: CreateRoomWizardFieldsProps) {
  return (
    <>
      <div className="wizard-stepper" aria-label="Setup wizard steps">
        <div
          className={`wizard-step-chip ${
            wizardStep === 1 ? 'active' : wizardStep > 1 ? 'done' : ''
          }`}
        >
          1. Room &amp; Theme
        </div>
        <div
          className={`wizard-step-chip ${
            wizardStep === 2 ? 'active' : wizardStep > 2 ? 'done' : ''
          }`}
        >
          2. Kids &amp; Mode
        </div>
        <div className={`wizard-step-chip ${wizardStep === 3 ? 'active' : ''}`}>
          3. Economy &amp; Go
        </div>
      </div>

      {wizardStep === 1 && (
        <>
          <div className="field">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="authRoomId" style={{ marginBottom: 0 }}>
                Room ID
              </label>
              <button type="button" className="btn btn-sm" onClick={onGenerateRoomCode}>
                Generate Code
              </button>
            </div>
            <input
              id="authRoomId"
              type="text"
              placeholder="e.g. LANIER2026"
              value={roomId}
              onChange={(e) => onChangeRoomId(e.target.value.toUpperCase())}
              autoComplete="off"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="createFamilyName">Family Name</label>
            <input
              id="createFamilyName"
              type="text"
              value={familyName}
              onChange={(e) => onChangeFamilyName(e.target.value)}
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
                  aria-label={`Select room icon ${icon}`}
                  aria-pressed={roomIcon === icon}
                  className={`emoji-chip ${roomIcon === icon ? 'active' : ''}`}
                  onClick={() => onChangeRoomIcon(icon)}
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
                    aria-label={`Select ${p.name} accent color`}
                    aria-pressed={accentColor === p.hex}
                    className={`color-swatch ${accentColor === p.hex ? 'active' : ''}`}
                    style={{ background: p.hex }}
                    title={p.name}
                    onClick={() => onChangeAccentColor(p.hex)}
                  />
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="createTz">Time Zone</label>
              <select
                id="createTz"
                value={timeZone}
                onChange={(e) => onChangeTimeZone(e.target.value)}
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
        </>
      )}

      {wizardStep === 2 && (
        <>
          <div className="flex items-center justify-between mb-2">
            <strong className="text-sm">Children ({kids.length}/6)</strong>
            {kids.length < 6 && (
              <button type="button" className="btn btn-sm" onClick={onAddKidRow}>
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
                    onChange={(e) => onUpdateKid(kid.key, { name: e.target.value })}
                    required
                  />
                </div>
                <div className="field" style={{ marginBottom: 6 }}>
                  <label>Age Mode</label>
                  <select
                    value={kid.uiMode}
                    onChange={(e) =>
                      onUpdateKid(kid.key, { uiMode: e.target.value as KidUiMode })
                    }
                  >
                    <option value="standard">Standard (ages 9+)</option>
                    <option value="junior">Junior (ages 5–8 · Read to Me)</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="picker-row">
                  {AVATAR_PRESETS.slice(0, 8).map((av) => (
                    <button
                      key={av}
                      type="button"
                      aria-label={`Select avatar ${av} for child ${idx + 1}`}
                      aria-pressed={kid.avatar === av}
                      className={`emoji-chip ${kid.avatar === av ? 'active' : ''}`}
                      style={{ minWidth: 40, minHeight: 40, fontSize: '1.1rem' }}
                      onClick={() => onUpdateKid(kid.key, { avatar: av })}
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
                    onClick={() => onRemoveKid(kid.key)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </>
      )}

      {wizardStep === 3 && (
        <>
          <div className="hint-box mb-3 text-xs">
            <strong>
              {roomIcon} {familyName || 'My Family'}
            </strong>{' '}
            · Room <strong className="db-mono">{sanitizeRoomId(roomId) || '(not set)'}</strong> ·{' '}
            {kids.map((k) => `${k.avatar} ${k.name || 'Kid'}`).join(', ')}
          </div>

          <label className="checkbox-row mt-2">
            <input
              type="checkbox"
              checked={includeStarterPack}
              onChange={(e) => onChangeIncludeStarterPack(e.target.checked)}
            />
            <span>
              Include <strong>Balanced Starter Economy Pack</strong> (50–70 DB/wk target · habits,
              bounties &amp; family-first rewards)
            </span>
          </label>
          <label className="checkbox-row mt-2">
            <input
              type="checkbox"
              checked={includeStarterQuest}
              onChange={(e) => onChangeIncludeStarterQuest(e.target.checked)}
            />
            <span>
              Launch a <strong>First-Week Co-Op Family Quest</strong> (20 chores → Pizza &amp; Movie
              Night)
            </span>
          </label>
        </>
      )}
    </>
  );
}
