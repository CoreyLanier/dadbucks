import { useState } from 'react';
import { X } from 'lucide-react';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { REWARD_CATEGORIES, REWARD_ICON_PRESETS } from '../../data/starterTemplates';
import type { RewardCategory, RewardItem, RoomData } from '../../types/dadbucks';

interface RewardEditorModalProps {
  data: RoomData;
  initial?: (Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) | null;
  onSave: (reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) => Promise<void>;
  onClose: () => void;
}

export function RewardEditorModal({ data, initial, onSave, onClose }: RewardEditorModalProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [icon, setIcon] = useState(initial?.icon ?? '🎟️');
  const [costDb, setCostDb] = useState(String(initial?.costDb ?? 15));
  const [category, setCategory] = useState<RewardCategory>(initial?.category ?? 'privileges');
  const [featured, setFeatured] = useState(initial?.featured ?? false);
  const [cooldownDays, setCooldownDays] = useState(
    initial?.cooldownDays ? String(initial.cooldownDays) : ''
  );
  const [maxStock, setMaxStock] = useState(initial?.maxStock ? String(initial.maxStock) : '');
  const [allowedKidIds, setAllowedKidIds] = useState<string[]>(initial?.allowedKidIds ?? []);
  const [active, setActive] = useState(initial?.active !== false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(onClose);

  const toggleKid = (id: string) => {
    setAllowedKidIds((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]
    );
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      setError('Enter a reward name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave({
        id: initial?.id,
        createdAt: initial?.createdAt,
        title: title.trim(),
        description: description.trim() || undefined,
        icon,
        costDb: Math.max(1, parseInt(costDb, 10) || 1),
        category,
        featured,
        cooldownDays: cooldownDays ? Math.max(1, parseInt(cooldownDays, 10) || 1) : undefined,
        maxStock: maxStock ? Math.max(1, parseInt(maxStock, 10) || 1) : undefined,
        allowedKidIds: allowedKidIds.length > 0 ? allowedKidIds : undefined,
        active
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save reward');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={initial?.id ? 'Edit reward' : 'New reward'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">{initial?.id ? 'Edit Reward' : 'New Reward'}</h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label>Icon</label>
            <div className="picker-row">
              {REWARD_ICON_PRESETS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  className={`emoji-chip ${icon === ic ? 'active' : ''}`}
                  onClick={() => setIcon(ic)}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label>Reward Title</label>
              <input
                type="text"
                placeholder="e.g. Pick Friday Dinner"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Cost (Dadbucks)</label>
              <input
                type="number"
                min={1}
                step={1}
                value={costDb}
                onChange={(e) => setCostDb(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>Description (optional)</label>
            <input
              type="text"
              placeholder="Details kids see before redeeming"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as RewardCategory)}
            >
              {REWARD_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label>Cooldown Days (optional)</label>
              <input
                type="number"
                min={1}
                step={1}
                placeholder="No limit"
                value={cooldownDays}
                onChange={(e) => setCooldownDays(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Max Stock (optional)</label>
              <input
                type="number"
                min={1}
                step={1}
                placeholder="Unlimited"
                value={maxStock}
                onChange={(e) => setMaxStock(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>Limit to Specific Kids (leave empty for everyone)</label>
            <div className="flex flex-wrap gap-2">
              {data.kidOrder.map((id) => {
                const k = data.kids[id];
                if (!k) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`filter-pill ${allowedKidIds.includes(id) ? 'active' : ''}`}
                    onClick={() => toggleKid(id)}
                  >
                    {k.avatar} {k.name}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
            />
            <span>
              <strong>⭐ Feature at top of Store</strong> (highlight preferred rewards over Cash Out)
            </span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <span>Active in kids’ Rewards Store</span>
          </label>

          {error && <div className="err-box">{error}</div>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={busy}>
            {busy ? 'Saving...' : 'Save Reward'}
          </button>
        </div>
      </div>
    </div>
  );
}
