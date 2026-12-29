import { useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { AVATAR_PRESETS, KID_COLOR_PRESETS } from '../../../data/starterTemplates';
import type { RoomDataAdapter } from '../../../services/dataAdapter';
import type { RoomData } from '../../../types/dadbucks';
import { useToast } from '../../../context/ToastContext';
import { hashKioskPin, isValidKioskPin } from '../../../utils/pin';

interface SettingsFamilyKioskTabProps {
  roomId: string;
  data: RoomData;
  adapter: RoomDataAdapter;
  onLaunchKiosk?: () => void;
}

export function SettingsFamilyKioskTab({
  roomId,
  data,
  adapter,
  onLaunchKiosk
}: SettingsFamilyKioskTabProps) {
  const { showToast } = useToast();
  const [newKidName, setNewKidName] = useState('');
  const [newKidAvatar, setNewKidAvatar] = useState(AVATAR_PRESETS[2]);
  const [kioskPinInput, setKioskPinInput] = useState('');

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

  return (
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
                  showToast(`${k.name} switched to ${isJunior ? 'Standard' : 'Junior'} Mode!`);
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
                aria-label={`Select avatar ${av}`}
                aria-pressed={newKidAvatar === av}
                className={`emoji-chip ${newKidAvatar === av ? 'active' : ''}`}
                style={{ minWidth: 40, minHeight: 40, fontSize: '1.1rem' }}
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
        <Lock size={14} style={{ verticalAlign: 'text-bottom' }} /> Shared-Tablet / Family Kiosk
        Mode
      </div>
      <div className="card-subtle">
        <div className="text-xs text-muted mb-2">
          Great for a shared family iPad: kids tap their own avatar to check chores, and Parent Mode
          is locked behind a 4-digit PIN (auto-relocks after 2 minutes idle).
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
  );
}
