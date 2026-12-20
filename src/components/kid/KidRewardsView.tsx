import { useState } from 'react';
import { Gift, Sparkles, Star, Target, X } from 'lucide-react';
import { REWARD_CATEGORIES } from '../../data/starterTemplates';
import { checkRewardEligibility, computeKidBalances } from '../../engine/balances';
import { formatDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RewardCategory, RewardItem, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';

interface KidRewardsViewProps {
  data: RoomData;
  kidId: string;
  adapter: RoomDataAdapter;
}

export function KidRewardsView({ data, kidId, adapter }: KidRewardsViewProps) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'featured' | RewardCategory>('all');
  const [confirmReward, setConfirmReward] = useState<RewardItem | null>(null);
  const [kidNote, setKidNote] = useState('');
  const [busy, setBusy] = useState(false);

  const kid = data.kids[kidId];
  const balances = computeKidBalances(data, kidId, Date.now(), data.settings.timeZone);
  const allRewards = Object.values(data.rewards).filter((r) => r.active);
  const featuredRewards = allRewards
    .filter((r) => r.featured && r.category !== 'cash_out')
    .sort((a, b) => a.costDb - b.costDb);

  const handlePinGoal = async (reward: RewardItem) => {
    const isPinned = kid?.activeGoalId === reward.id;
    await adapter.setKidGoal(kidId, { activeGoalId: isPinned ? null : reward.id });
    showToast(isPinned ? 'Unpinned savings goal.' : `Pinned "${reward.title}" as your goal!`);
  };

  const handleRedeem = async () => {
    if (!confirmReward) return;
    setBusy(true);
    try {
      await adapter.requestRedemption(confirmReward.id, kidId, kidNote);
      showToast(`Requested "${confirmReward.title}"! ${formatDb(confirmReward.costDb)} reserved.`);
      setConfirmReward(null);
      setKidNote('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Redemption failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const renderRewardCard = (r: RewardItem, isCashOut = false) => {
    const elig = checkRewardEligibility(data, kidId, r, Date.now());
    const isPinned = kid?.activeGoalId === r.id;
    const pct = Math.min(100, Math.max(0, Math.round((Math.max(0, balances.availableDb) / r.costDb) * 100)));

    return (
      <article
        key={r.id}
        className={`ticket-card ${r.featured && !isCashOut ? 'featured' : ''} ${
          isCashOut ? 'cashout' : ''
        }`}
      >
        <div className="ticket-body">
          <div className="ticket-header">
            <div className="row-main">
              <div className="row-icon">{r.icon}</div>
              <div style={{ minWidth: 0 }}>
                <div className="row-title">{r.title}</div>
                {r.description && <div className="row-meta">{r.description}</div>}
              </div>
            </div>
            <span className="ticket-price">{formatDb(r.costDb)}</span>
          </div>
          <div className="row-pills" style={{ marginTop: 2 }}>
            {r.featured && !isCashOut && (
              <span className="pill pill-gold">
                <Star size={11} fill="currentColor" aria-hidden="true" /> Best Value
              </span>
            )}
            {elig.remainingStock !== undefined && (
              <span className="pill pill-blue">{elig.remainingStock} left</span>
            )}
            {r.cooldownDays && (
              <span className="pill pill-muted">{r.cooldownDays}d cooldown</span>
            )}
          </div>
          {!elig.eligible && elig.missingDb > 0 && (
            <div style={{ marginTop: 'auto', paddingTop: 4 }}>
              <div className="progress-track" style={{ height: 7 }}>
                <div className="progress-fill gold" style={{ width: `${pct}%` }} />
              </div>
              <div className="text-xs text-muted mt-2">
                Need {formatDb(elig.missingDb)} more ({pct}%)
              </div>
            </div>
          )}
        </div>

        <div className="ticket-divider" aria-hidden="true" />

        <div className="ticket-footer">
          <button
            type="button"
            className={`btn btn-sm ${isPinned ? 'btn-gold' : ''}`}
            onClick={() => handlePinGoal(r)}
            title="Pin as Savings Goal"
          >
            <Target size={14} aria-hidden="true" /> {isPinned ? 'Goal' : 'Save'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${elig.eligible ? 'btn-primary' : ''}`}
            style={{ flex: 1 }}
            disabled={!elig.eligible}
            onClick={() => {
              setConfirmReward(r);
              setKidNote('');
            }}
          >
            {elig.eligible ? 'Redeem Now' : elig.reason || 'Unavailable'}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon" aria-hidden="true">
              <Gift size={16} />
            </span>
            Rewards Store
          </h2>
          <p className="section-sub">
            You have <strong className="db-mono" style={{ color: 'var(--emerald)' }}>{formatDb(balances.availableDb)}</strong> available to spend.
          </p>
        </div>
      </div>

      <div className="filter-row">
        <button
          type="button"
          className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All Rewards
        </button>
        <button
          type="button"
          className={`filter-pill ${filter === 'featured' ? 'active' : ''}`}
          onClick={() => setFilter('featured')}
        >
          Featured
        </button>
        {REWARD_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`filter-pill ${filter === c.id ? 'active' : ''}`}
            onClick={() => setFilter(c.id)}
          >
            <span aria-hidden="true">{c.icon}</span> {c.shortLabel}
          </button>
        ))}
      </div>

      {/* Spotlight Featured Rewards first */}
      {(filter === 'all' || filter === 'featured') && featuredRewards.length > 0 && (
        <div className="mb-3">
          <div className="section-header">
            <h3 className="section-title">
              <span className="section-icon gold" aria-hidden="true">
                <Sparkles size={15} />
              </span>
              Top Picks &amp; Experiences
            </h3>
          </div>
          <div className="grid-rewards">
            {featuredRewards.map((r) => renderRewardCard(r, false))}
          </div>
        </div>
      )}

      {/* Remaining categories in order, Cash Out always LAST */}
      {filter !== 'featured' &&
        REWARD_CATEGORIES.map((cat) => {
          if (filter !== 'all' && filter !== cat.id) return null;
          const items = allRewards
            .filter((r) => {
              if (r.category !== cat.id) return false;
              if (filter === 'all' && r.featured && !cat.isCashOut) return false;
              return true;
            })
            .sort((a, b) => a.costDb - b.costDb);
          if (items.length === 0) return null;
          return (
            <div key={cat.id} className="mb-3">
              <div className="section-header">
                <div>
                  <h3 className="section-title" style={{ opacity: cat.isCashOut ? 0.72 : 1 }}>
                    {cat.icon} {cat.label}
                  </h3>
                  <p className="section-sub">{cat.description}</p>
                </div>
              </div>
              <div className="grid-rewards">
                {items.map((r) => renderRewardCard(r, Boolean(cat.isCashOut)))}
              </div>
            </div>
          );
        })}

      {confirmReward && (
        <div className="modal-backdrop" onClick={() => setConfirmReward(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={`Redeem ${confirmReward.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                Redeem {confirmReward.icon} {confirmReward.title}?
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setConfirmReward(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="card-subtle mb-3">
                <div className="flex justify-between text-sm mb-2">
                  <span>Current available</span>
                  <strong>{formatDb(balances.availableDb)}</strong>
                </div>
                <div className="flex justify-between text-sm mb-2">
                  <span>Reserved for this reward</span>
                  <strong style={{ color: 'var(--gold)' }}>−{formatDb(confirmReward.costDb)}</strong>
                </div>
                <hr className="divider" style={{ margin: '8px 0' }} />
                <div className="flex justify-between text-sm">
                  <span>Available after request</span>
                  <strong style={{ color: 'var(--emerald)' }}>
                    {formatDb(balances.availableDb - confirmReward.costDb)}
                  </strong>
                </div>
              </div>
              <div className="field">
                <label>Note for Parent (optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Can I use it tonight?"
                  value={kidNote}
                  onChange={(e) => setKidNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setConfirmReward(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleRedeem}
                disabled={busy}
              >
                {busy ? 'Sending...' : 'Confirm Redeem'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
