import { useState } from 'react';
import {
  Award,
  Clock,
  Flame,
  HandCoins,
  Palette,
  Send,
  ShieldCheck,
  Target,
  Ticket
} from 'lucide-react';
import { BADGE_CATALOG } from '../../data/starterTemplates';
import { computeKidBalances } from '../../engine/balances';
import { computeGoalMatchBreakdown, priceNamedBigGoal } from '../../engine/economy';
import { formatDb, formatRelativeTime } from '../../engine/normalize';
import { getKidCosmeticUnlocks } from '../../engine/rituals';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type {
  AvatarFrameId,
  BanknoteThemeId,
  RedemptionRequest,
  RoomData
} from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { FamilyQuestCard } from '../shared/FamilyQuestCard';
import { MysteryBountyCard } from '../shared/MysteryBountyCard';
import { KidHomeModals } from './home/KidHomeModals';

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
  const [showAllBadges, setShowAllBadges] = useState(false);

  const [reqModal, setReqModal] = useState<'transfer' | 'iou' | null>(null);
  const [reqToKid, setReqToKid] = useState(data.kidOrder.find((id) => id !== kidId) ?? '');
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

  const pinnedReward = kid.activeGoalId ? data.rewards[kid.activeGoalId] : undefined;
  const customGoal = !pinnedReward ? (kid.customGoal ?? null) : null;
  const customMatch = customGoal ? computeGoalMatchBreakdown(customGoal) : null;
  const activeGoal = pinnedReward
    ? { title: pinnedReward.title, icon: pinnedReward.icon, targetDb: pinnedReward.costDb }
    : (customGoal ?? null);

  const effectiveGoalTarget = customMatch ? customMatch.kidShareDb : (activeGoal?.targetDb ?? 1);
  const goalPct = activeGoal
    ? Math.min(
        100,
        Math.max(0, Math.round((Math.max(0, balances.availableDb) / effectiveGoalTarget) * 100))
      )
    : 0;
  const goalRemaining = activeGoal ? Math.max(0, effectiveGoalTarget - balances.availableDb) : 0;

  const maxIouDb = Math.max(0, Math.round(data.settings.maxIouDebtDb ?? 25));
  const pendingIouDb = Object.values(data.requests)
    .filter((r) => r.type === 'iou' && r.fromKidId === kidId && r.status === 'pending')
    .reduce((sum, r) => sum + Math.max(0, Math.round(r.amountDb || 0)), 0);
  const currentAndPendingIouDb = balances.outstandingIouDb + pendingIouDb;
  const remainingIouHeadroom = Math.max(0, maxIouDb - currentAndPendingIouDb);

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
      showToast(
        `Cancelled "${red.rewardTitle}" — ${formatDb(red.costDb)} returned to your wallet!`
      );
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
    const parsedUsd = parseFloat(customUsd);
    const goalPricing =
      Number.isFinite(parsedUsd) && parsedUsd > 0 ? priceNamedBigGoal(parsedUsd) : null;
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
              <span className="banknote-pill gold db-mono">
                {formatDb(balances.heldDb)} reserved
              </span>
            )}
            {balances.outstandingIouDb > 0 && (
              <span className="banknote-pill danger db-mono">
                IOU: {formatDb(balances.outstandingIouDb)}
              </span>
            )}
            <span className="banknote-pill gold db-mono">
              +{formatDb(balances.weeklyEarnedDb)} this week
            </span>
            <span className="banknote-pill">{balances.weeklyChoresCompleted} chores/wk</span>
          </div>
          {balances.availableDb < 0 && (
            <div
              className="text-xs"
              style={{ fontWeight: 700, color: '#ffe4e6', position: 'relative' }}
            >
              Balance is negative — finish chores to pay it back!
            </div>
          )}
        </div>

        <div
          className="card"
          style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
        >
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
                    <span className="pill pill-blue db-mono">{customGoal.rateDbPerUsd} DB/$1</span>
                  )}
                  <span
                    className={`pill ${customGoal.parentApproved ? 'pill-emerald' : 'pill-muted'}`}
                  >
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
                <div
                  className="goal-match-track"
                  role="progressbar"
                  aria-valuenow={goalPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${activeGoal.title} savings progress ${goalPct}%`}
                  title="Gold: your savings · Green: parent match"
                >
                  <div
                    className="goal-match-fill-kid"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (Math.min(Math.max(0, balances.availableDb), customMatch.kidShareDb) /
                            customMatch.targetDb) *
                            100
                        )
                      )}%`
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
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-valuenow={goalPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${activeGoal.title} savings progress ${goalPct}%`}
                >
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
                <span
                  className="pill pill-blue"
                  title="Auto-protects a missed day. Earn 1 every 7-day streak (max 2)."
                >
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

        {(data.settings.enableKidTransfers ||
          (data.settings.enableIouRequests && !isJunior)) && (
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
              {isJunior
                ? 'Goes through Parent approval first.'
                : 'Both go through Parent approval first.'}
            </div>
          </div>
        )}
      </div>

      <div className="events-grid">
        <FamilyQuestCard data={data} role="kid" />
        <MysteryBountyCard data={data} role="kid" kidId={kidId} adapter={adapter} />
      </div>

      {approvedTickets.length > 0 && (
        <div className="card mb-3">
          <div className="font-bold text-sm mb-2 flex items-center gap-2">
            <Ticket size={16} color="var(--gold)" aria-hidden="true" /> My Active Tickets (
            {approvedTickets.length})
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
        {(
          [
            ['all', `All (${BADGE_CATALOG.length})`],
            ['unlocked', `Unlocked (${Object.keys(kid.badges ?? {}).length})`],
            [
              'locked',
              `Locked (${Math.max(0, BADGE_CATALOG.length - Object.keys(kid.badges ?? {}).length)})`
            ]
          ] as const
        ).map(([id, label]) => (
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
        {(showAllBadges || badgeFilter !== 'all' ? filteredBadges : filteredBadges.slice(0, 6)).map(
          (b) => {
            const unlocked = Boolean(kid.badges?.[b.id]);
            return (
              <div key={b.id} className={`medallion-tile ${unlocked ? 'unlocked' : 'locked'}`}>
                <div className="medallion-ring" aria-hidden="true">
                  {b.icon}
                </div>
                <div className="medallion-name">{b.name}</div>
                <div className="medallion-hint">{b.hint}</div>
              </div>
            );
          }
        )}
      </div>
      {badgeFilter === 'all' && filteredBadges.length > 6 && (
        <div className="mt-3" style={{ textAlign: 'center' }}>
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={showAllBadges}
            onClick={() => setShowAllBadges((v) => !v)}
          >
            {showAllBadges ? 'Show fewer badges' : `Show all ${filteredBadges.length} badges`}
          </button>
        </div>
      )}

      <KidHomeModals
        data={data}
        kid={kid}
        siblings={siblings}
        goalModal={goalModal}
        hasActiveGoal={Boolean(activeGoal)}
        customTitle={customTitle}
        customIcon={customIcon}
        customTarget={customTarget}
        customUsd={customUsd}
        onChangeCustomTitle={setCustomTitle}
        onChangeCustomIcon={setCustomIcon}
        onChangeCustomTarget={setCustomTarget}
        onChangeCustomUsd={setCustomUsd}
        onCloseGoalModal={() => setGoalModal(false)}
        onSaveCustomGoal={saveCustomGoal}
        onClearGoal={clearGoal}
        reqModal={reqModal}
        reqToKid={reqToKid}
        reqAmt={reqAmt}
        reqNote={reqNote}
        maxIouDb={maxIouDb}
        currentAndPendingIouDb={currentAndPendingIouDb}
        remainingIouHeadroom={remainingIouHeadroom}
        onChangeReqToKid={setReqToKid}
        onChangeReqAmt={setReqAmt}
        onChangeReqNote={setReqNote}
        onCloseReqModal={() => setReqModal(null)}
        onSubmitKidRequest={submitKidRequest}
        activeTicket={activeTicket}
        onCloseActiveTicket={() => setActiveTicket(null)}
        wardrobeOpen={wardrobeOpen}
        cosmetics={cosmetics}
        activeFoil={activeFoil}
        activeFrame={activeFrame}
        onCloseWardrobe={() => setWardrobeOpen(false)}
        onEquipCosmetic={handleEquipCosmetic}
      />
    </div>
  );
}
