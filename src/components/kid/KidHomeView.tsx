import { useState } from 'react';
import { Award, Clock, Flame, HandCoins, Send, ShieldCheck, Target, X } from 'lucide-react';
import { BADGE_CATALOG } from '../../data/starterTemplates';
import { computeKidBalances } from '../../engine/balances';
import { formatDb, formatRelativeTime } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';

interface KidHomeViewProps {
  data: RoomData;
  kidId: string;
  adapter: RoomDataAdapter;
  onGoToRewards: () => void;
}

export function KidHomeView({ data, kidId, adapter, onGoToRewards }: KidHomeViewProps) {
  const { showToast } = useToast();
  const kid = data.kids[kidId];
  const [goalModal, setGoalModal] = useState(false);
  const [customTitle, setCustomTitle] = useState(kid?.customGoal?.title ?? '');
  const [customIcon, setCustomIcon] = useState(kid?.customGoal?.icon ?? '🎯');
  const [customTarget, setCustomTarget] = useState(String(kid?.customGoal?.targetDb ?? 50));

  const [reqModal, setReqModal] = useState<'transfer' | 'iou' | null>(null);
  const [reqToKid, setReqToKid] = useState(
    data.kidOrder.find((id) => id !== kidId) ?? ''
  );
  const [reqAmt, setReqAmt] = useState('5');
  const [reqNote, setReqNote] = useState('');

  if (!kid) return null;

  const balances = computeKidBalances(data, kidId, Date.now(), data.settings.timeZone);
  const siblings = data.kidOrder.filter((id) => id !== kidId && data.kids[id]);

  // Active savings goal (either pinned reward or custom goal)
  const pinnedReward = kid.activeGoalId ? data.rewards[kid.activeGoalId] : undefined;
  const activeGoal = pinnedReward
    ? { title: pinnedReward.title, icon: pinnedReward.icon, targetDb: pinnedReward.costDb }
    : kid.customGoal ?? null;

  const goalPct = activeGoal
    ? Math.min(100, Math.max(0, Math.round((Math.max(0, balances.availableDb) / activeGoal.targetDb) * 100)))
    : 0;
  const goalRemaining = activeGoal ? Math.max(0, activeGoal.targetDb - balances.availableDb) : 0;

  const myPendingRedemptions = Object.values(data.redemptions).filter(
    (r) => r.kidId === kidId && (r.status === 'pending' || r.status === 'approved')
  );
  const myPendingRequests = Object.values(data.requests).filter(
    (r) => r.fromKidId === kidId && r.status === 'pending'
  );

  const saveCustomGoal = async () => {
    if (!customTitle.trim()) {
      showToast('Enter a goal name.', 'error');
      return;
    }
    await adapter.setKidGoal(kidId, {
      customGoal: {
        title: customTitle.trim(),
        icon: customIcon || '🎯',
        targetDb: Math.max(1, parseInt(customTarget, 10) || 10)
      }
    });
    showToast('Savings goal updated!');
    setGoalModal(false);
  };

  const clearGoal = async () => {
    await adapter.setKidGoal(kidId, { activeGoalId: null, customGoal: null });
    showToast('Savings goal cleared.');
    setGoalModal(false);
  };

  const submitKidRequest = async () => {
    if (!reqModal) return;
    try {
      await adapter.createKidRequest({
        type: reqModal,
        fromKidId: kidId,
        toKidId: reqModal === 'transfer' ? reqToKid : undefined,
        amountDb: Math.max(1, parseInt(reqAmt, 10) || 1),
        note: reqNote
      });
      showToast('Sent to Parent for approval!');
      setReqModal(null);
      setReqNote('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Request failed', 'error');
    }
  };

  return (
    <div>
      <div className="adaptive-split">
        <div className={`banknote-card ${balances.availableDb < 0 ? 'negative' : ''}`}>
          <div className="banknote-top">
            <span className="banknote-seal">
              <ShieldCheck size={14} aria-hidden="true" /> Dadbucks Mint
            </span>
            <span className="banknote-serial">{kid.name.toUpperCase()}</span>
          </div>
          <div className="banknote-balance-wrap">
            <div className="banknote-label">Available Dadbucks</div>
            <div className="hero-amount">{formatDb(balances.availableDb)}</div>
          </div>
          <div className="banknote-pills">
            {balances.heldDb > 0 && (
              <span className="banknote-pill gold db-mono">{formatDb(balances.heldDb)} reserved</span>
            )}
            <span className="banknote-pill gold db-mono">+{formatDb(balances.weeklyEarnedDb)} this week</span>
            <span className="banknote-pill">{balances.weeklyChoresCompleted} chores/wk</span>
          </div>
          {balances.availableDb < 0 && (
            <div className="text-xs" style={{ fontWeight: 700, color: '#ffe4e6', position: 'relative' }}>
              Balance is negative — finish chores to pay it back!
            </div>
          )}
        </div>

        {/* Savings Goal Card */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
            <div className="font-bold flex items-center gap-2">
              <Target size={18} color="var(--gold)" aria-hidden="true" /> Savings Goal
            </div>
            <div className="flex gap-2 flex-wrap">
              <button type="button" className="btn btn-sm" onClick={() => setGoalModal(true)}>
                {activeGoal ? 'Edit Goal' : 'Custom Goal'}
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={onGoToRewards}>
                Browse Rewards
              </button>
            </div>
          </div>
          {activeGoal ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="font-bold">
                  {activeGoal.icon} {activeGoal.title}
                </div>
                <span className="pill pill-gold db-mono">
                  {formatDb(Math.max(0, balances.availableDb))} / {formatDb(activeGoal.targetDb)}
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill gold" style={{ width: `${goalPct}%` }} />
              </div>
              <div className="text-xs text-muted mt-2">
                {goalRemaining === 0
                  ? 'You have enough Dadbucks! Tap Browse Rewards to redeem it!'
                  : `${formatDb(goalRemaining)} more to go (${goalPct}%)`}
              </div>
            </div>
          ) : (
            <div className="text-sm text-muted">
              Pin a favorite reward from the Rewards Store or set a custom goal to track progress!
            </div>
          )}
        </div>
      </div>

      {/* Streak + Quick Transfer/IOU Actions */}
      <div className="grid-2 mb-3">
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="flex items-center justify-between">
            <div>
              <div className="stat-label">Current Streak</div>
              <div
                className="db-mono"
                style={{ fontSize: '1.85rem', fontWeight: 700, color: 'var(--gold)', marginTop: 2 }}
              >
                {kid.streakCurrent} days
              </div>
              <div className="text-xs text-muted">Best streak: {kid.streakBest} days</div>
            </div>
            <div
              className="section-icon gold"
              style={{ width: 48, height: 48, borderRadius: 'var(--md-sys-shape-full)' }}
              aria-hidden="true"
            >
              <Flame size={24} />
            </div>
          </div>
        </div>

        {(data.settings.enableKidTransfers || data.settings.enableIouRequests) && (
          <div className="card" style={{ marginBottom: 0 }}>
            <div className="stat-label mb-2">Quick Actions</div>
            <div className="flex flex-wrap gap-2">
              {data.settings.enableKidTransfers && siblings.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setReqToKid(siblings[0]);
                    setReqAmt('5');
                    setReqNote('');
                    setReqModal('transfer');
                  }}
                >
                  <Send size={14} /> Send to Sibling
                </button>
              )}
              {data.settings.enableIouRequests && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setReqAmt('5');
                    setReqNote('');
                    setReqModal('iou');
                  }}
                >
                  <HandCoins size={14} /> Ask for IOU
                </button>
              )}
            </div>
            <div className="text-xs text-muted mt-2">
              Both go through Parent approval first.
            </div>
          </div>
        )}
      </div>

      {/* Pending Requests Tracker */}
      {(myPendingRedemptions.length > 0 || myPendingRequests.length > 0) && (
        <div className="card">
          <div className="font-bold text-sm mb-2 flex items-center gap-2">
            <Clock size={16} color="var(--gold)" aria-hidden="true" /> Waiting on Parent
          </div>
          {myPendingRedemptions.map((r) => (
            <div key={r.id} className="list-row">
              <div className="row-main items-center">
                <div className="row-icon">{r.rewardIcon}</div>
                <div>
                  <div className="row-title">{r.rewardTitle}</div>
                  <div className="row-meta">
                    {formatDb(r.costDb)} · {formatRelativeTime(r.createdAt)}
                  </div>
                </div>
              </div>
              <span className={`pill ${r.status === 'approved' ? 'pill-emerald' : 'pill-gold'}`}>
                {r.status === 'approved' ? 'Approved!' : 'Held'}
              </span>
            </div>
          ))}
          {myPendingRequests.map((q) => (
            <div key={q.id} className="list-row">
              <div className="row-main items-center">
                <div className="row-icon">{q.type === 'transfer' ? '💸' : '🤝'}</div>
                <div>
                  <div className="row-title">
                    {q.type === 'transfer'
                      ? `Send to ${data.kids[q.toKidId ?? '']?.name ?? 'Sibling'}`
                      : 'IOU Request'}
                  </div>
                  <div className="row-meta">{q.note}</div>
                </div>
              </div>
              <span className="pill pill-purple">{formatDb(q.amountDb)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Badges Showcase — Circular Enamel Medallions */}
      <div className="section-header">
        <div>
          <h3 className="section-title">
            <span className="section-icon gold" aria-hidden="true">
              <Award size={16} />
            </span>
            Badges ({Object.keys(kid.badges ?? {}).length}/{BADGE_CATALOG.length})
          </h3>
          <p className="section-sub">Unlock medallions by completing chores, streaks &amp; saving!</p>
        </div>
      </div>
      <div className="medallions-grid">
        {BADGE_CATALOG.map((b) => {
          const unlocked = Boolean(kid.badges?.[b.id]);
          return (
            <div key={b.id} className={`medallion-tile ${unlocked ? 'unlocked' : 'locked'}`}>
              <div className="medallion-ring" aria-hidden="true">{b.icon}</div>
              <div className="medallion-name">{b.name}</div>
              <div className="medallion-hint">{b.hint}</div>
            </div>
          );
        })}
      </div>

      {/* Custom Goal Modal */}
      {goalModal && (
        <div className="modal-backdrop" onClick={() => setGoalModal(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Custom savings goal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">🎯 Custom Savings Goal</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setGoalModal(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-row-2">
                <div className="field">
                  <label>Goal Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Lego Set"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Target (DB)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={customTarget}
                    onChange={(e) => setCustomTarget(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Emoji Icon</label>
                <input
                  type="text"
                  maxLength={4}
                  value={customIcon}
                  onChange={(e) => setCustomIcon(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              {activeGoal && (
                <button type="button" className="btn btn-danger" onClick={clearGoal}>
                  Clear Goal
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={saveCustomGoal}>
                Save Goal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer / IOU Modal */}
      {reqModal && (
        <div className="modal-backdrop" onClick={() => setReqModal(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={reqModal === 'transfer' ? 'Send Dadbucks to sibling' : 'Ask parent for an IOU'}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {reqModal === 'transfer' ? '💸 Send DB to Sibling' : '🤝 Ask Parent for an IOU'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setReqModal(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              {reqModal === 'transfer' && (
                <div className="field">
                  <label>Send To</label>
                  <select value={reqToKid} onChange={(e) => setReqToKid(e.target.value)}>
                    {siblings.map((id) => (
                      <option key={id} value={id}>
                        {data.kids[id]?.avatar} {data.kids[id]?.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Amount (DB)</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={reqAmt}
                  onChange={(e) => setReqAmt(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Note</label>
                <input
                  type="text"
                  placeholder={reqModal === 'transfer' ? 'Why are you sharing?' : 'What is it for?'}
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setReqModal(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={submitKidRequest}>
                Send Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
