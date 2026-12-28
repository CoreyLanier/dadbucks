import { useState } from 'react';
import { Award, Clock, Flame, HandCoins, Palette, Send, ShieldCheck, Target, Ticket, X } from 'lucide-react';
import { BADGE_CATALOG, STARTER_CUSTOM_GOALS } from '../../data/starterTemplates';
import { computeKidBalances } from '../../engine/balances';
import { computeGoalMatchBreakdown, priceNamedBigGoal } from '../../engine/economy';
import { getKidCosmeticUnlocks } from '../../engine/rituals';
import { formatDb, formatRelativeTime } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { AvatarFrameId, BanknoteThemeId, RedemptionRequest, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { FamilyQuestCard } from '../shared/FamilyQuestCard';
import { MysteryBountyCard } from '../shared/MysteryBountyCard';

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
  const [customTarget, setCustomTarget] = useState(String(kid?.customGoal?.targetDb ?? 300));
  const [customUsd, setCustomUsd] = useState(
    kid?.customGoal?.retailPriceUsd ? String(kid.customGoal.retailPriceUsd) : ''
  );
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  const [reqModal, setReqModal] = useState<'transfer' | 'iou' | null>(null);
  const [reqToKid, setReqToKid] = useState(
    data.kidOrder.find((id) => id !== kidId) ?? ''
  );
  const [reqAmt, setReqAmt] = useState('5');
  const [reqNote, setReqNote] = useState('');
  const [activeTicket, setActiveTicket] = useState<RedemptionRequest | null>(null);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);

  useEscapeKey(() => {
    if (wardrobeOpen) setWardrobeOpen(false);
    else if (activeTicket) setActiveTicket(null);
    else if (reqModal) setReqModal(null);
    else if (goalModal) setGoalModal(false);
  });

  const openGoalModal = () => {
    setCustomTitle(kid?.customGoal?.title ?? '');
    setCustomIcon(kid?.customGoal?.icon ?? '🎯');
    setCustomTarget(String(kid?.customGoal?.targetDb ?? 300));
    setCustomUsd(kid?.customGoal?.retailPriceUsd ? String(kid.customGoal.retailPriceUsd) : '');
    setGoalModal(true);
  };

  if (!kid) return null;

  const isJunior = kid.uiMode === 'junior';
  const balances = computeKidBalances(data, kidId, Date.now(), data.settings.timeZone);
  const cosmetics = getKidCosmeticUnlocks(data, kidId);
  const activeFoil = kid.banknoteTheme ?? 'classic_mint';
  const activeFrame = kid.avatarFrame ?? 'none';
  const siblings = data.kidOrder.filter((id) => id !== kidId && data.kids[id]);

  const handleEquipCosmetic = async (patch: {
    banknoteTheme?: BanknoteThemeId;
    avatarFrame?: AvatarFrameId;
  }) => {
    try {
      await adapter.setKidCosmetics(kidId, patch);
      showToast('Mint style updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update style', 'error');
    }
  };

  // Active savings goal (either pinned reward or custom goal)
  const pinnedReward = kid.activeGoalId ? data.rewards[kid.activeGoalId] : undefined;
  const customGoal = !pinnedReward ? kid.customGoal ?? null : null;
  const customMatch = customGoal ? computeGoalMatchBreakdown(customGoal) : null;
  const activeGoal = pinnedReward
    ? { title: pinnedReward.title, icon: pinnedReward.icon, targetDb: pinnedReward.costDb }
    : customGoal ?? null;

  const effectiveGoalTarget = customMatch ? customMatch.kidShareDb : activeGoal?.targetDb ?? 1;
  const goalPct = activeGoal
    ? Math.min(100, Math.max(0, Math.round((Math.max(0, balances.availableDb) / effectiveGoalTarget) * 100)))
    : 0;
  const goalRemaining = activeGoal ? Math.max(0, effectiveGoalTarget - balances.availableDb) : 0;

  const maxIouDb = Math.max(0, Math.round(data.settings.maxIouDebtDb ?? 25));
  const pendingIouDb = Object.values(data.requests)
    .filter((r) => r.type === 'iou' && r.fromKidId === kidId && r.status === 'pending')
    .reduce((sum, r) => sum + Math.max(0, Math.round(r.amountDb || 0)), 0);
  const remainingIouHeadroom = Math.max(0, maxIouDb - (balances.outstandingIouDb + pendingIouDb));

  const parsedUsd = parseFloat(customUsd);
  const goalPricing =
    Number.isFinite(parsedUsd) && parsedUsd > 0 ? priceNamedBigGoal(parsedUsd) : null;

  const filteredBadges = BADGE_CATALOG.filter((b) => {
    const unlocked = Boolean(kid.badges?.[b.id]);
    if (badgeFilter === 'unlocked') return unlocked;
    if (badgeFilter === 'locked') return !unlocked;
    return true;
  });

  const approvedTickets = Object.values(data.redemptions).filter(
    (r) => r.kidId === kidId && r.status === 'approved'
  );
  const waitingRedemptions = Object.values(data.redemptions).filter(
    (r) => r.kidId === kidId && r.status === 'pending'
  );
  const myPendingRequests = Object.values(data.requests).filter(
    (r) => r.fromKidId === kidId && r.status === 'pending'
  );

  const handleCancelRedemption = async (red: RedemptionRequest) => {
    try {
      await adapter.cancelPendingRedemption(red.id, kidId);
      showToast(`Cancelled "${red.rewardTitle}" — ${formatDb(red.costDb)} returned to your wallet!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel request', 'error');
    }
  };

  const handleCancelRequest = async (reqId: string) => {
    try {
      await adapter.cancelPendingKidRequest(reqId, kidId);
      showToast('Request cancelled!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel request', 'error');
    }
  };

  const saveCustomGoal = async () => {
    if (!customTitle.trim()) {
      showToast('Enter a goal name.', 'error');
      return;
    }
    const targetDb = goalPricing
      ? goalPricing.targetDb
      : Math.max(1, parseInt(customTarget, 10) || 10);
    await adapter.setKidGoal(kidId, {
      customGoal: {
        title: customTitle.trim(),
        icon: customIcon || '🎯',
        targetDb,
        retailPriceUsd: goalPricing ? goalPricing.retailPriceUsd : undefined,
        rateDbPerUsd: goalPricing ? goalPricing.rateDbPerUsd : undefined
      }
    });
    showToast('Named Big Goal saved! Ask a parent to approve it.');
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
        <div
          className={`banknote-card ${
            balances.availableDb < 0 ? 'negative' : `foil-${activeFoil}`
          }`}
        >
          <div className="banknote-top">
            <span className="banknote-seal">
              <ShieldCheck size={14} aria-hidden="true" /> Dadbucks Mint
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="banknote-pill"
                style={{ cursor: 'pointer', border: 'none' }}
                onClick={() => setWardrobeOpen(true)}
                aria-label="Customize banknote theme and avatar frame"
              >
                <Palette size={12} aria-hidden="true" /> Style
              </button>
              <span className="banknote-serial">{kid.name.toUpperCase()}</span>
            </div>
          </div>
          <div className="banknote-balance-wrap">
            <div className="banknote-label">Available Dadbucks</div>
            <div className="hero-amount">{formatDb(balances.availableDb)}</div>
          </div>
          <div className="banknote-pills">
            {balances.heldDb > 0 && (
              <span className="banknote-pill gold db-mono">{formatDb(balances.heldDb)} reserved</span>
            )}
            {balances.outstandingIouDb > 0 && (
              <span className="banknote-pill db-mono" style={{ background: 'rgba(244,63,94,0.28)' }}>
                IOU: {formatDb(balances.outstandingIouDb)}
              </span>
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
              <button type="button" className="btn btn-sm" onClick={openGoalModal}>
                {activeGoal ? 'Edit Goal' : 'Custom Goal'}
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={onGoToRewards}>
                Browse Rewards
              </button>
            </div>
          </div>
          {activeGoal ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                <div className="font-bold">
                  {activeGoal.icon} {activeGoal.title}
                </div>
                <span className="pill pill-gold db-mono">
                  {formatDb(Math.max(0, balances.availableDb))} / {formatDb(effectiveGoalTarget)}
                </span>
              </div>
              {customGoal && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {customGoal.rateDbPerUsd && (
                    <span className="pill pill-blue db-mono">
                      {customGoal.rateDbPerUsd} DB/$1
                    </span>
                  )}
                  <span className={`pill ${customGoal.parentApproved ? 'pill-emerald' : 'pill-muted'}`}>
                    {customGoal.parentApproved ? 'Parent Approved ✓' : 'Waiting Parent Approval'}
                  </span>
                  {customMatch && customMatch.hasActiveMatch && (
                    <span className="pill pill-gold db-mono">
                      Parent Match: +{formatDb(customMatch.matchDb)} ({customMatch.parentMatchPct}%)
                    </span>
                  )}
                </div>
              )}
              {customMatch && customMatch.hasActiveMatch ? (
                <div className="goal-match-track" title="Gold: your savings · Green: parent match">
                  <div
                    className="goal-match-fill-kid"
                    style={{
                      width: `${Math.min(100, Math.round((Math.min(Math.max(0, balances.availableDb), customMatch.kidShareDb) / customMatch.targetDb) * 100))}%`
                    }}
                  />
                  <div
                    className="goal-match-fill-parent"
                    style={{
                      width: `${Math.round((customMatch.matchDb / customMatch.targetDb) * 100)}%`
                    }}
                  />
                </div>
              ) : (
                <div className="progress-track">
                  <div className="progress-fill gold" style={{ width: `${goalPct}%` }} />
                </div>
              )}
              <div className="text-xs text-muted mt-2">
                {customMatch && customMatch.hasActiveMatch ? (
                  <>
                    You save <strong>{formatDb(customMatch.kidShareDb)}</strong> + Parent matches{' '}
                    <strong>{formatDb(customMatch.matchDb)}</strong> ·{' '}
                  </>
                ) : null}
                {goalRemaining === 0
                  ? customGoal?.parentApproved
                    ? 'Goal reached! Ask a parent to fulfill it!'
                    : 'You have enough Dadbucks! Tap Browse Rewards to redeem it!'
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
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="pill pill-blue" title="Auto-protects a missed day. Earn 1 every 7-day streak (max 2).">
                  🛡️ {kid.streakShields ?? 0}/2 Shields
                </span>
                {data.settings.streakPauseActive && (
                  <span className="pill pill-emerald">🏖️ Paused &amp; Safe</span>
                )}
              </div>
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

        {(data.settings.enableKidTransfers || (data.settings.enableIouRequests && !isJunior)) && (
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
              {data.settings.enableIouRequests && !isJunior && (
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
              {isJunior ? 'Goes through Parent approval first.' : 'Both go through Parent approval first.'}
            </div>
          </div>
        )}
      </div>

      {/* Weekly Co-Op Family Quest (GAME-03) & Golden Envelope (GAME-04) */}
      <FamilyQuestCard data={data} role="kid" />
      <MysteryBountyCard data={data} role="kid" kidId={kidId} adapter={adapter} />

      {/* Active Approved Reward Tickets Wallet (KID-04) */}
      {approvedTickets.length > 0 && (
        <div className="card mb-3">
          <div className="font-bold text-sm mb-2 flex items-center gap-2">
            <Ticket size={16} color="var(--gold)" aria-hidden="true" /> My Active Tickets ({approvedTickets.length})
          </div>
          <div className="grid-2">
            {approvedTickets.map((t) => (
              <button
                key={t.id}
                type="button"
                className="active-ticket-card"
                onClick={() => setActiveTicket(t)}
              >
                <span className="active-ticket-icon" aria-hidden="true">
                  {t.rewardIcon}
                </span>
                <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                  <div className="font-bold text-sm">{t.rewardTitle}</div>
                  <div className="text-xs text-muted">Tap to show Parent &amp; use!</div>
                </div>
                <span className="pill pill-gold">Ready!</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Pending Requests Tracker */}
      {(waitingRedemptions.length > 0 || myPendingRequests.length > 0) && (
        <div className="card">
          <div className="font-bold text-sm mb-2 flex items-center gap-2">
            <Clock size={16} color="var(--gold)" aria-hidden="true" /> Waiting on Parent
          </div>
          {waitingRedemptions.map((r) => (
            <div key={r.id} className="list-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <div className="row-main items-center">
                <div className="row-icon">{r.rewardIcon}</div>
                <div>
                  <div className="row-title">{r.rewardTitle}</div>
                  <div className="row-meta">
                    {formatDb(r.costDb)} · {formatRelativeTime(r.createdAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="pill pill-gold">Held</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleCancelRedemption(r)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ))}
          {myPendingRequests.map((q) => (
            <div key={q.id} className="list-row" style={{ flexWrap: 'wrap', gap: 6 }}>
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
              <div className="flex items-center gap-2">
                <span className="pill pill-purple">{formatDb(q.amountDb)}</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleCancelRequest(q.id)}
                >
                  Cancel
                </button>
              </div>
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
      <div className="badge-filter-row" role="tablist" aria-label="Filter badges">
        {([
          ['all', `All (${BADGE_CATALOG.length})`],
          ['unlocked', `Unlocked (${Object.keys(kid.badges ?? {}).length})`],
          ['locked', `Locked (${Math.max(0, BADGE_CATALOG.length - Object.keys(kid.badges ?? {}).length)})`]
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={badgeFilter === id}
            className={`filter-pill ${badgeFilter === id ? 'active' : ''}`}
            onClick={() => setBadgeFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="medallions-grid">
        {filteredBadges.map((b) => {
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
              <div className="field">
                <label>Quick Ideas</label>
                <div className="flex flex-wrap gap-2">
                  {STARTER_CUSTOM_GOALS.map((sg) => (
                    <button
                      key={sg.title}
                      type="button"
                      className="filter-pill"
                      onClick={() => {
                        setCustomTitle(sg.title);
                        setCustomIcon(sg.icon);
                        setCustomTarget(String(sg.targetDb));
                        const matchUsd = /\$([0-9]+)/.exec(sg.title);
                        setCustomUsd(matchUsd ? matchUsd[1] : '');
                      }}
                    >
                      {sg.icon} {sg.title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="goal-pricer-box">
                <div className="font-bold text-xs mb-1">Guided Named Big Goal Pricer</div>
                <div className="text-xs text-muted mb-2">
                  Better rates than raw cash (20 DB/$1): <strong>$20–$49 = 12 DB/$1</strong> ·{' '}
                  <strong>$50+ = 10 DB/$1</strong>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Store Price in USD (optional — auto-calculates DB)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    placeholder="e.g. 50"
                    value={customUsd}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomUsd(val);
                      const num = parseFloat(val);
                      if (Number.isFinite(num) && num > 0) {
                        setCustomTarget(String(priceNamedBigGoal(num).targetDb));
                      }
                    }}
                  />
                </div>
                {goalPricing && (
                  <>
                    <div className="goal-pricer-summary">
                      <span className="pill pill-gold db-mono">
                        {goalPricing.rateDbPerUsd} DB/$1 → {formatDb(goalPricing.targetDb)}
                      </span>
                      <span className="text-xs text-muted">
                        ~{goalPricing.estimatedWeeks} wks at 60 DB/wk
                        {goalPricing.savingsVsCashDb > 0
                          ? ` · Saves ${goalPricing.savingsVsCashDb} DB vs. raw cash!`
                          : ''}
                      </span>
                    </div>
                    {goalPricing.warning && (
                      <div className="text-xs mt-2" style={{ color: 'var(--gold)' }}>
                        ⚠️ {goalPricing.warning}
                      </div>
                    )}
                  </>
                )}
              </div>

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
              {reqModal === 'iou' && (
                <div className="hint-box mb-2 text-xs">
                  IOU Limit: <strong>{formatDb(maxIouDb)}</strong> · Current + pending:{' '}
                  <strong>{formatDb(balances.outstandingIouDb + pendingIouDb)}</strong> · Available to borrow:{' '}
                  <strong>{formatDb(remainingIouHeadroom)}</strong>
                </div>
              )}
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
      {activeTicket && (
        <div className="modal-backdrop" onClick={() => setActiveTicket(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={`Active ticket ${activeTicket.rewardTitle}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">🎟️ Active Reward Ticket</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setActiveTicket(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              <div className="banknote-card" style={{ textAlign: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: '3rem' }}>{activeTicket.rewardIcon}</div>
                <div className="font-bold" style={{ fontSize: '1.35rem', marginTop: 6 }}>
                  {activeTicket.rewardTitle}
                </div>
                <div className="banknote-label mt-2">
                  Approved for {kid.name} · {formatDb(activeTicket.costDb)} paid
                </div>
              </div>
              <p className="text-sm text-muted">
                Show this golden pass to a parent when you&apos;re ready to redeem it!
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => setActiveTicket(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {wardrobeOpen && (
        <div className="modal-backdrop" onClick={() => setWardrobeOpen(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Mint Wardrobe: Banknote Themes and Avatar Frames"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <Palette size={18} aria-hidden="true" /> Mint Wardrobe
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setWardrobeOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="font-bold text-sm mb-2">Banknote Foil Themes</div>
              <div className="wardrobe-grid mb-3">
                {cosmetics.themes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!t.unlocked}
                    className={`wardrobe-tile ${activeFoil === t.id ? 'active' : ''} ${
                      !t.unlocked ? 'locked' : ''
                    }`}
                    onClick={() => handleEquipCosmetic({ banknoteTheme: t.id })}
                  >
                    <div className={`wardrobe-swatch foil-${t.id}`} />
                    <div className="font-bold text-xs">
                      {t.icon} {t.name}
                    </div>
                    <div className="text-xs text-muted">
                      {t.unlocked ? (activeFoil === t.id ? 'Equipped ✓' : 'Unlocked') : `🔒 ${t.unlockHint}`}
                    </div>
                  </button>
                ))}
              </div>

              <div className="font-bold text-sm mb-2">Avatar Frames</div>
              <div className="wardrobe-grid">
                {cosmetics.frames.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    disabled={!f.unlocked}
                    className={`wardrobe-tile ${activeFrame === f.id ? 'active' : ''} ${
                      !f.unlocked ? 'locked' : ''
                    }`}
                    onClick={() => handleEquipCosmetic({ avatarFrame: f.id })}
                  >
                    <div className={`row-icon avatar-frame-${f.id}`} style={{ width: 34, height: 34 }}>
                      {kid.avatar}
                    </div>
                    <div className="font-bold text-xs">
                      {f.icon} {f.name}
                    </div>
                    <div className="text-xs text-muted">
                      {f.unlocked ? (activeFrame === f.id ? 'Equipped ✓' : 'Unlocked') : `🔒 ${f.unlockHint}`}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => setWardrobeOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
