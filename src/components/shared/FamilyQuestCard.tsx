import { useState } from 'react';
import { PartyPopper, Plus, Trash2, Users, X } from 'lucide-react';
import { FAMILY_QUEST_PRESETS } from '../../data/starterTemplates';
import { evaluateFamilyQuestProgress } from '../../engine/gamification';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { FamilyQuestMetric, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';
import { useEscapeKey } from '../../utils/useEscapeKey';

interface FamilyQuestCardProps {
  data: RoomData;
  role: 'parent' | 'kid';
  adapter?: RoomDataAdapter;
}

export function FamilyQuestCard({ data, role, adapter }: FamilyQuestCardProps) {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState(FAMILY_QUEST_PRESETS[0].title);
  const [icon, setIcon] = useState(FAMILY_QUEST_PRESETS[0].icon);
  const [metric, setMetric] = useState<FamilyQuestMetric>(FAMILY_QUEST_PRESETS[0].metric);
  const [targetCount, setTargetCount] = useState(String(FAMILY_QUEST_PRESETS[0].targetCount));
  const [rewardLabel, setRewardLabel] = useState(FAMILY_QUEST_PRESETS[0].rewardLabel);
  const [bonusDbPerKid, setBonusDbPerKid] = useState(String(FAMILY_QUEST_PRESETS[0].bonusDbPerKid));
  const [busy, setBusy] = useState(false);

  useEscapeKey(() => {
    if (modalOpen) setModalOpen(false);
  });

  const progress = evaluateFamilyQuestProgress(data);

  const applyPreset = (idx: number) => {
    const p = FAMILY_QUEST_PRESETS[idx];
    if (!p) return;
    setTitle(p.title);
    setIcon(p.icon);
    setMetric(p.metric);
    setTargetCount(String(p.targetCount));
    setRewardLabel(p.rewardLabel);
    setBonusDbPerKid(String(p.bonusDbPerKid));
  };

  const handleSaveQuest = async () => {
    if (!adapter) return;
    if (!title.trim() || !rewardLabel.trim()) {
      showToast('Enter a quest title and reward.', 'error');
      return;
    }
    setBusy(true);
    try {
      await adapter.setFamilyQuest({
        title: title.trim(),
        icon: icon.trim() || '🤝',
        metric,
        targetCount: Math.max(1, parseInt(targetCount, 10) || 10),
        rewardLabel: rewardLabel.trim(),
        bonusDbPerKid: Math.max(0, parseInt(bonusDbPerKid, 10) || 0)
      });
      showToast('Weekly Family Quest started!');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start quest', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async () => {
    if (!adapter) return;
    setBusy(true);
    try {
      const res = await adapter.claimFamilyQuest();
      fireConfetti();
      showToast(
        res.bonusDbPerKid > 0
          ? `Quest celebrated! +${res.bonusDbPerKid} DB bonus credited to ${res.rewardedKids} kids!`
          : 'Quest celebrated! Enjoy your family reward!'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not claim quest', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (!adapter) return;
    try {
      await adapter.setFamilyQuest(null);
      showToast('Family Quest cleared.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not clear quest', 'error');
    }
  };

  if (!progress) {
    if (role !== 'parent' || !adapter) return null;
    return (
      <>
        <div className="quest-card flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="section-icon gold" aria-hidden="true">
              <Users size={16} />
            </span>
            <div>
              <div className="font-bold text-sm">Weekly Co-Op Family Quest</div>
              <div className="text-xs text-muted">
                Set a shared goal so siblings team up for a family treat!
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-gold"
            onClick={() => setModalOpen(true)}
          >
            <Plus size={14} aria-hidden="true" /> Start Weekly Quest
          </button>
        </div>

        {modalOpen && (
          <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
            <div
              className="modal-card"
              role="dialog"
              aria-modal="true"
              aria-label="Start weekly family quest"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h3 className="modal-title">🤝 Start Weekly Family Quest</h3>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close"
                  onClick={() => setModalOpen(false)}
                >
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body">
                <div className="field">
                  <label>Quick Presets</label>
                  <div className="flex flex-wrap gap-2">
                    {FAMILY_QUEST_PRESETS.map((p, idx) => (
                      <button
                        key={p.title}
                        type="button"
                        className={`filter-pill ${title === p.title ? 'active' : ''}`}
                        onClick={() => applyPreset(idx)}
                      >
                        {p.icon} {p.title}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="form-row-2">
                  <div className="field">
                    <label>Quest Title</label>
                    <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
                  </div>
                  <div className="field">
                    <label>Icon</label>
                    <input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} />
                  </div>
                </div>
                <div className="form-row-2">
                  <div className="field">
                    <label>Goal Metric</label>
                    <select
                      value={metric}
                      onChange={(e) => setMetric(e.target.value as FamilyQuestMetric)}
                    >
                      <option value="chores_completed">Combined Chores Completed</option>
                      <option value="db_earned">Combined DB Earned</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Target Count</label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={targetCount}
                      onChange={(e) => setTargetCount(e.target.value)}
                    />
                  </div>
                </div>
                <div className="form-row-2">
                  <div className="field">
                    <label>Family Reward</label>
                    <input
                      value={rewardLabel}
                      onChange={(e) => setRewardLabel(e.target.value)}
                      maxLength={100}
                      placeholder="e.g. Family Pizza & Movie Night"
                    />
                  </div>
                  <div className="field">
                    <label>Bonus DB per Kid (optional)</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={1}
                      value={bonusDbPerKid}
                      onChange={(e) => setBonusDbPerKid(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={handleSaveQuest}
                >
                  {busy ? 'Starting...' : 'Launch Quest'}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  const { quest, currentCount, targetCount: goalCount, pct, completed, perKidContributions } = progress;
  const unit = quest.metric === 'db_earned' ? ' DB' : ' chores';

  return (
    <div className={`quest-card ${completed ? 'completed' : ''}`}>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="row-main" style={{ flex: 1, minWidth: 200 }}>
          <div className="row-icon">{quest.icon}</div>
          <div style={{ minWidth: 0 }}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="pill pill-gold">Weekly Co-Op Quest</span>
              {quest.claimedAt && <span className="pill pill-emerald">Celebrated ✓</span>}
              {completed && !quest.claimedAt && <span className="pill pill-emerald">Goal Reached!</span>}
            </div>
            <div className="font-bold mt-1">{quest.title}</div>
            <div className="text-xs text-muted">
              Reward: <strong>{quest.rewardLabel}</strong>
              {quest.bonusDbPerKid ? ` (+${quest.bonusDbPerKid} DB each)` : ''}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="pill pill-gold db-mono">
            {currentCount} / {goalCount}
            {unit}
          </span>
          {role === 'parent' && adapter && (
            <>
              <button
                type="button"
                className="icon-btn"
                title="Replace quest"
                aria-label="Replace family quest"
                onClick={() => setModalOpen(true)}
              >
                <Plus size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Clear quest"
                aria-label="Clear family quest"
                onClick={handleClear}
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
      </div>

      <div
        className="progress-track mt-2"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${quest.title} progress ${currentCount} of ${goalCount}${unit}`}
      >
        <div
          className={`progress-fill ${completed ? 'emerald' : 'gold'}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap mt-2">
        <div className="quest-contrib-row" style={{ marginTop: 0 }}>
          {perKidContributions.map((k) => (
            <span key={k.kidId} className="pill pill-muted db-mono">
              {k.avatar} {k.name}: {k.count}
              {unit}
            </span>
          ))}
        </div>
        {role === 'parent' && adapter && completed && !quest.claimedAt && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={handleClaim}
          >
            <PartyPopper size={14} aria-hidden="true" /> Claim &amp; Celebrate!
          </button>
        )}
      </div>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Replace weekly family quest"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">🤝 New Weekly Family Quest</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field">
                <label>Quick Presets</label>
                <div className="flex flex-wrap gap-2">
                  {FAMILY_QUEST_PRESETS.map((p, idx) => (
                    <button
                      key={p.title}
                      type="button"
                      className={`filter-pill ${title === p.title ? 'active' : ''}`}
                      onClick={() => applyPreset(idx)}
                    >
                      {p.icon} {p.title}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>Quest Title</label>
                  <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
                </div>
                <div className="field">
                  <label>Icon</label>
                  <input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} />
                </div>
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>Goal Metric</label>
                  <select
                    value={metric}
                    onChange={(e) => setMetric(e.target.value as FamilyQuestMetric)}
                  >
                    <option value="chores_completed">Combined Chores Completed</option>
                    <option value="db_earned">Combined DB Earned</option>
                  </select>
                </div>
                <div className="field">
                  <label>Target Count</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={targetCount}
                    onChange={(e) => setTargetCount(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>Family Reward</label>
                  <input
                    value={rewardLabel}
                    onChange={(e) => setRewardLabel(e.target.value)}
                    maxLength={100}
                  />
                </div>
                <div className="field">
                  <label>Bonus DB per Kid (optional)</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={1}
                    value={bonusDbPerKid}
                    onChange={(e) => setBonusDbPerKid(e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={handleSaveQuest}
              >
                {busy ? 'Saving...' : 'Launch Quest'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
