import { useMemo, useState } from 'react';
import { CalendarCheck2, Camera, Check, Inbox, Minus, PauseCircle, PlayCircle, Plus, RotateCcw, ShoppingBag, Target, Users, X } from 'lucide-react';
import { computeKidBalances } from '../../engine/balances';
import { evaluateDeadline } from '../../engine/chores';
import { computeEconomyHealth, computeGoalMatchBreakdown, MAX_PARENT_MATCH_PCT } from '../../engine/economy';
import { formatDb, formatRelativeTime } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { ChoreClaim, KidRequest, LedgerEntryType, RedemptionRequest, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';
import { formatPhotoExpiryCountdown } from '../../utils/imageCompress';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { FamilyQuestCard } from '../shared/FamilyQuestCard';
import { MysteryBountyCard } from '../shared/MysteryBountyCard';
import { EconomyHealthPanel } from './EconomyHealthPanel';
import { SundayMintReviewModal } from './SundayMintReviewModal';

interface ParentDashboardProps {
  data: RoomData;
  adapter: RoomDataAdapter;
}

type ManualType = Extract<LedgerEntryType, 'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'>;

export function ParentDashboard({ data, adapter }: ParentDashboardProps) {
  const { showToast } = useToast();

  // Manual entry modal state
  const [manualKidId, setManualKidId] = useState<string | null>(null);
  const [manualType, setManualType] = useState<ManualType>('bonus');
  const [manualAmt, setManualAmt] = useState('5');
  const [manualNote, setManualNote] = useState('');

  // Custom approval modal for adjusting DB or adding redo feedback
  const [reviewClaim, setReviewClaim] = useState<ChoreClaim | null>(null);
  const [reviewMode, setReviewMode] = useState<'approve' | 'reject'>('approve');
  const [reviewDb, setReviewDb] = useState('0');
  const [reviewNote, setReviewNote] = useState('');

  // Family Streak Pause (Vacation / Sick Day) modal
  const [pauseModalOpen, setPauseModalOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState('');
  const [pauseBusy, setPauseBusy] = useState(false);

  // Co-Parent Handoff Note state
  const [handoffEditing, setHandoffEditing] = useState(false);
  const [handoffDraft, setHandoffDraft] = useState(data.settings.parentHandoffNote ?? '');
  const [batchBusy, setBatchBusy] = useState(false);

  // Economy Health panel toggle (ECON-02)
  const [economyOpen, setEconomyOpen] = useState(false);

  // Named Big Goal approval modal (ECON-01 / GAME-02)
  const [goalReviewKidId, setGoalReviewKidId] = useState<string | null>(null);
  const [goalReviewTarget, setGoalReviewTarget] = useState('300');
  const [goalReviewMatchPct, setGoalReviewMatchPct] = useState('10');

  // Photo Proof Lightbox modal (BLAZE-03)
  const [lightboxClaim, setLightboxClaim] = useState<ChoreClaim | null>(null);

  // Sunday Family Mint Review modal (PAR-04)
  const [mintReviewOpen, setMintReviewOpen] = useState(false);

  useEscapeKey(() => {
    if (lightboxClaim) setLightboxClaim(null);
    else if (goalReviewKidId) setGoalReviewKidId(null);
    else if (pauseModalOpen) setPauseModalOpen(false);
    else if (reviewClaim) setReviewClaim(null);
    else if (manualKidId) setManualKidId(null);
  });

  const economyHealth = useMemo(() => computeEconomyHealth(data), [data]);

  const pendingClaims = Object.values(data.choreClaims)
    .filter((c) => c.status === 'pending_approval')
    .sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0));

  const pendingRedemptions = Object.values(data.redemptions)
    .filter((r) => r.status === 'pending' || r.status === 'approved')
    .sort((a, b) => a.createdAt - b.createdAt);

  const pendingRequests = Object.values(data.requests)
    .filter((q) => q.status === 'pending')
    .sort((a, b) => a.createdAt - b.createdAt);

  const totalQueue = pendingClaims.length + pendingRedemptions.length + pendingRequests.length;

  const kidSummaries = data.kidOrder
    .map((kidId) => {
      const kid = data.kids[kidId];
      if (!kid) return null;
      return {
        kidId,
        kid,
        balances: computeKidBalances(data, kidId, Date.now(), data.settings.timeZone)
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const familyTotalDb = kidSummaries.reduce((sum, k) => sum + k.balances.availableDb, 0);
  const familyWeeklyChores = kidSummaries.reduce(
    (sum, k) => sum + k.balances.weeklyChoresCompleted,
    0
  );

  const pendingGoalKids = kidSummaries.filter(
    (k) => k.kid.customGoal && !k.kid.customGoal.parentApproved
  );
  const readyGoalKids = kidSummaries.filter((k) => {
    const goal = k.kid.customGoal;
    if (!goal || !goal.parentApproved) return false;
    const br = computeGoalMatchBreakdown(goal);
    return k.balances.availableDb >= br.kidShareDb;
  });

  const openGoalReview = (kidId: string) => {
    const g = data.kids[kidId]?.customGoal;
    if (!g) return;
    setGoalReviewKidId(kidId);
    setGoalReviewTarget(String(g.targetDb));
    setGoalReviewMatchPct(String(g.parentMatchPct ?? 10));
  };

  const handleApproveGoal = async () => {
    if (!goalReviewKidId) return;
    try {
      await adapter.approveKidGoal(goalReviewKidId, {
        targetDb: Math.max(1, parseInt(goalReviewTarget, 10) || 1),
        parentMatchPct: Math.min(
          MAX_PARENT_MATCH_PCT,
          Math.max(0, parseInt(goalReviewMatchPct, 10) || 0)
        )
      });
      fireConfetti();
      showToast('Named Big Goal approved!');
      setGoalReviewKidId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not approve goal', 'error');
    }
  };

  const handleFulfillGoal = async (kidId: string) => {
    try {
      const res = await adapter.fulfillNamedGoal(kidId);
      fireConfetti();
      showToast(
        res.matchDb > 0
          ? `Goal fulfilled! Kid saved ${res.kidShareDb} DB + Parent matched ${res.matchDb} DB!`
          : `Goal fulfilled! ${res.kidShareDb} DB redeemed.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not fulfill goal', 'error');
    }
  };

  const openManual = (kidId: string, type: ManualType) => {
    setManualKidId(kidId);
    setManualType(type);
    setManualAmt('5');
    setManualNote('');
  };

  const submitManual = async () => {
    if (!manualKidId) return;
    try {
      await adapter.addManualLedgerEntry({
        kidId: manualKidId,
        type: manualType,
        amountDb: Math.max(1, parseInt(manualAmt, 10) || 1),
        note: manualNote
      });
      if (manualType === 'bonus' || manualType === 'gift') fireConfetti();
      showToast('Updated Dadbucks balance!');
      setManualKidId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error updating balance', 'error');
    }
  };

  const quickApproveClaim = async (claim: ChoreClaim) => {
    const chore = data.chores[claim.choreId];
    const awarded = chore
      ? evaluateDeadline(chore, claim.submittedAt ?? Date.now(), data.settings.timeZone).effectiveValueDb
      : 1;
    try {
      const res = await adapter.resolveChoreClaim(claim.id, 'approve', { awardedDb: awarded });
      fireConfetti();
      const badgeSuffix =
        res.newBadges.length > 0 ? ` Unlocked ${res.newBadges.length} badge!` : '';
      showToast(
        awarded === 0
          ? `Approved! Family habit recorded.${badgeSuffix}`
          : res.newBadges.length > 0
            ? `Approved (+${awarded} DB) & unlocked ${res.newBadges.length} badge!`
            : `Approved! +${awarded} DB credited.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    }
  };

  const openClaimReview = (claim: ChoreClaim, mode: 'approve' | 'reject') => {
    const chore = data.chores[claim.choreId];
    const suggested = chore
      ? evaluateDeadline(chore, claim.submittedAt ?? Date.now(), data.settings.timeZone).effectiveValueDb
      : 1;
    setReviewClaim(claim);
    setReviewMode(mode);
    setReviewDb(String(suggested));
    setReviewNote('');
  };

  const submitClaimReview = async () => {
    if (!reviewClaim) return;
    try {
      if (reviewMode === 'approve') {
        await adapter.resolveChoreClaim(reviewClaim.id, 'approve', {
          awardedDb: Math.max(0, parseInt(reviewDb, 10) || 0),
          feedback: reviewNote
        });
        fireConfetti();
        showToast('Chore approved with custom amount!');
      } else {
        await adapter.resolveChoreClaim(reviewClaim.id, 'reject', { feedback: reviewNote });
        showToast('Sent back to kid with feedback.');
      }
      setReviewClaim(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleRedemption = async (red: RedemptionRequest, action: 'approve' | 'fulfill' | 'decline') => {
    try {
      await adapter.resolveRedemption(red.id, action);
      showToast(
        action === 'decline'
          ? `Declined & refunded ${red.costDb} DB.`
          : action === 'fulfill'
            ? `Marked fulfilled: ${red.rewardTitle}!`
            : `Approved: ${red.rewardTitle}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleRequest = async (req: KidRequest, action: 'approve' | 'decline') => {
    try {
      await adapter.resolveKidRequest(req.id, action);
      showToast(action === 'approve' ? 'Request approved!' : 'Request declined.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleToggleStreakPause = async (enable: boolean, reasonText?: string) => {
    setPauseBusy(true);
    try {
      await adapter.setStreakPause(enable, reasonText);
      showToast(
        enable
          ? '🏖️ Family Streak Pause enabled — streaks are protected!'
          : '🔥 Streaks resumed right where everyone left off!'
      );
      setPauseModalOpen(false);
      setPauseReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update streak pause', 'error');
    } finally {
      setPauseBusy(false);
    }
  };

  const pendingClaimsTotalDb = pendingClaims.reduce((sum, c) => {
    const ch = data.chores[c.choreId];
    return sum + (ch ? evaluateDeadline(ch, c.submittedAt ?? Date.now(), data.settings.timeZone).effectiveValueDb : 1);
  }, 0);

  const handleBatchApprove = async () => {
    if (pendingClaims.length === 0) return;
    setBatchBusy(true);
    try {
      const res = await adapter.batchApproveClaims(pendingClaims.map((c) => c.id));
      fireConfetti();
      showToast(
        `Approved ${res.approvedCount} chores (+${res.totalDb} DB)${
          res.newBadgesCount > 0 ? ` · ${res.newBadgesCount} badges!` : '!'
        }`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Batch approve failed', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleSaveHandoff = async () => {
    try {
      await adapter.updateParentHandoffNote(handoffDraft);
      setHandoffEditing(false);
      showToast('Co-parent handoff note saved!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save note', 'error');
    }
  };

  const REDO_CHIPS = [
    'Check the floor',
    'Dirty clothes in hamper',
    'Almost there — finish last step!',
    'Wipe counters too',
    'Double-check checklist'
  ];

  return (
    <div>
      <div className="treasury-kpi-strip" aria-label="Family treasury summary">
        <div className="treasury-kpi">
          <span className="kpi-label">Family Vault</span>
          <span className="kpi-value accent">{formatDb(familyTotalDb)}</span>
        </div>
        <div className="treasury-kpi">
          <span className="kpi-label">Pending</span>
          <span className={`kpi-value ${totalQueue > 0 ? 'warn' : ''}`}>{totalQueue}</span>
        </div>
        <div className="treasury-kpi">
          <span className="kpi-label">Chores / Wk</span>
          <span className="kpi-value">{familyWeeklyChores}</span>
        </div>
        <button
          type="button"
          className="treasury-kpi"
          onClick={() => setEconomyOpen((v) => !v)}
          aria-expanded={economyOpen}
        >
          <span className="kpi-label">Economy</span>
          <span
            className={`kpi-value ${
              economyHealth.overallStatus === 'warning'
                ? 'danger'
                : economyHealth.overallStatus === 'watch'
                  ? 'warn'
                  : 'accent'
            }`}
          >
            {economyHealth.overallStatus === 'warning'
              ? 'Warning'
              : economyHealth.overallStatus === 'watch'
                ? 'Watch'
                : 'Balanced'}
          </span>
        </button>
      </div>

      {economyOpen && <EconomyHealthPanel data={data} adapter={adapter} />}

      <FamilyQuestCard data={data} role="parent" adapter={adapter} />
      <MysteryBountyCard data={data} role="parent" adapter={adapter} />

      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon" aria-hidden="true">
              <Users size={16} />
            </span>
            Family Treasury
          </h2>
          <p className="section-sub">Whole-number balances &amp; quick adjustments.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            className="btn btn-sm btn-gold"
            onClick={() => setMintReviewOpen(true)}
          >
            <CalendarCheck2 size={14} aria-hidden="true" /> Sunday Mint Review
          </button>
          {data.settings.streakPauseActive ? (
            <button
              type="button"
              className="btn btn-sm btn-gold"
              disabled={pauseBusy}
              onClick={() => handleToggleStreakPause(false)}
            >
              <PlayCircle size={14} aria-hidden="true" /> Resume Streaks
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              disabled={pauseBusy}
              onClick={() => {
                setPauseReason('');
                setPauseModalOpen(true);
              }}
            >
              <PauseCircle size={14} aria-hidden="true" /> Vacation Pause
            </button>
          )}
        </div>
      </div>

      <div className="grid-2 mb-3">
        {kidSummaries.map(({ kidId, kid, balances: b }) => (
            <div key={kidId} className="card kid-treasury-card">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2" style={{ minWidth: 0, flex: 1 }}>
                  <div className={`row-icon avatar-frame-${kid.avatarFrame ?? 'none'}`} style={{ borderColor: kid.color }}>
                    {kid.avatar}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="font-bold">{kid.name}</div>
                    <div className="text-xs text-muted">
                      {kid.streakCurrent}d streak · 🛡️ {kid.streakShields ?? 0}/2 · {b.weeklyChoresCompleted} chores/wk
                    </div>
                    {b.outstandingIouDb > 0 && (
                      <div className="mt-1 flex items-center gap-2 flex-wrap">
                        <span className="pill pill-danger db-mono">
                          IOU Owed: {formatDb(b.outstandingIouDb)}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                          onClick={() => {
                            setManualKidId(kidId);
                            setManualType('iou_repay');
                            setManualAmt(String(b.outstandingIouDb));
                            setManualNote('IOU Repayment');
                          }}
                        >
                          Repay IOU
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="kid-balance-col">
                  <div
                    className="db-mono"
                    style={{
                      fontSize: '1.35rem',
                      fontWeight: 700,
                      color: b.availableDb < 0 ? 'var(--danger)' : 'var(--emerald)'
                    }}
                  >
                    {formatDb(b.availableDb)}
                  </div>
                  <div className="text-xs text-muted">
                    {b.heldDb > 0 ? `${formatDb(b.heldDb)} held` : 'Available'}
                  </div>
                </div>
              </div>
              <div className="kid-card-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => openManual(kidId, 'bonus')}
                >
                  <Plus size={14} aria-hidden="true" /> Bonus
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => openManual(kidId, 'fine')}
                >
                  <Minus size={14} aria-hidden="true" /> Fine
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => openManual(kidId, 'custom_spend')}
                >
                  <ShoppingBag size={14} aria-hidden="true" /> Spend
                </button>
              </div>
            </div>
        ))}
      </div>

      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon gold" aria-hidden="true">
              <Inbox size={16} />
            </span>
            Approval Inbox
            {totalQueue > 0 && <span className="pill pill-danger">{totalQueue} waiting</span>}
          </h2>
          <p className="section-sub">Verify chores, fulfill rewards, and review requests.</p>
        </div>
        {pendingClaims.length >= 2 && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={batchBusy}
            onClick={handleBatchApprove}
          >
            <Check size={14} aria-hidden="true" />{' '}
            {batchBusy
              ? 'Approving...'
              : `Approve All Chores (${pendingClaims.length} · +${pendingClaimsTotalDb} DB)`}
          </button>
        )}
      </div>

      <div className="handoff-card mb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-xs">Co-Parent Handoff Note (Parents Only)</div>
          {!handoffEditing && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setHandoffDraft(data.settings.parentHandoffNote ?? '');
                setHandoffEditing(true);
              }}
            >
              {data.settings.parentHandoffNote ? 'Edit' : 'Add Note'}
            </button>
          )}
        </div>
        {handoffEditing ? (
          <div className="mt-2">
            <textarea
              rows={2}
              maxLength={400}
              placeholder="e.g. Promised Leo ice cream Saturday if bedroom stays clean."
              value={handoffDraft}
              onChange={(e) => setHandoffDraft(e.target.value)}
            />
            <div className="flex gap-2 mt-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveHandoff}>
                Save Note
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setHandoffEditing(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : data.settings.parentHandoffNote ? (
          <div className="mt-1">
            <div className="text-sm">{data.settings.parentHandoffNote}</div>
            {data.settings.parentHandoffUpdatedBy && (
              <div className="text-xs text-muted mt-1">
                Updated by {data.settings.parentHandoffUpdatedBy}
                {data.settings.parentHandoffUpdatedAt
                  ? ` · ${formatRelativeTime(data.settings.parentHandoffUpdatedAt)}`
                  : ''}
              </div>
            )}
          </div>
        ) : (
          <div className="text-xs text-muted mt-1">
            Share quick notes between parents (promises, exceptions, chore reminders).
          </div>
        )}
      </div>

      {totalQueue === 0 && pendingGoalKids.length === 0 && readyGoalKids.length === 0 ? (
        <div className="empty-state">All caught up! Zero pending approvals right now.</div>
      ) : (
        <div className="inbox-panel">
          {pendingGoalKids.map(({ kidId, kid }) => {
            const g = kid.customGoal!;
            return (
              <div key={`goal-pending-${kidId}`} className="inbox-row kind-request">
                <div className="row-main">
                  <div className="row-icon">{g.icon}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-title">
                      {kid.avatar} {kid.name} pinned a Named Big Goal: {g.title}
                    </div>
                    <div className="row-pills">
                      <span className="pill pill-gold db-mono">{formatDb(g.targetDb)}</span>
                      {g.retailPriceUsd && (
                        <span className="pill pill-muted">${g.retailPriceUsd} ({g.rateDbPerUsd ?? 12} DB/$1)</span>
                      )}
                      <span className="pill pill-blue">Needs Parent Approval</span>
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => openGoalReview(kidId)}
                  >
                    <Target size={14} aria-hidden="true" /> Review &amp; Match
                  </button>
                </div>
              </div>
            );
          })}

          {readyGoalKids.map(({ kidId, kid }) => {
            const g = kid.customGoal!;
            const br = computeGoalMatchBreakdown(g);
            return (
              <div key={`goal-ready-${kidId}`} className="inbox-row kind-redemption">
                <div className="row-main">
                  <div className="row-icon">{g.icon}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-title">
                      {kid.avatar} {kid.name} reached goal: {g.title}!
                    </div>
                    <div className="row-pills">
                      <span className="pill pill-emerald db-mono">Kid share: {formatDb(br.kidShareDb)}</span>
                      {br.matchDb > 0 && (
                        <span className="pill pill-gold db-mono">Parent match: +{formatDb(br.matchDb)}</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleFulfillGoal(kidId)}
                  >
                    <Check size={14} aria-hidden="true" /> Fulfill Goal
                  </button>
                </div>
              </div>
            );
          })}
          {pendingClaims.map((claim) => {
            const chore = data.chores[claim.choreId];
            const kid = data.kids[claim.kidId];
            const deadline = chore
              ? evaluateDeadline(chore, claim.submittedAt ?? Date.now(), data.settings.timeZone)
              : null;
            const suggested = deadline?.effectiveValueDb ?? chore?.valueDb ?? 1;
            return (
              <div key={claim.id} className="inbox-row">
                <div className="row-main">
                  <div className="row-icon">{chore?.icon ?? '✅'}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-title">
                      {kid?.avatar} {kid?.name} finished {chore?.title ?? 'Chore'}
                    </div>
                    {claim.kidNote && <div className="row-meta">“{claim.kidNote}”</div>}
                    <div className="row-pills">
                      <span className="pill pill-emerald db-mono">
                        {suggested === 0 ? 'Family Habit ✓' : `+${formatDb(suggested)}`}
                      </span>
                      {claim.completedSteps && claim.completedSteps.length > 0 && (
                        <span className="pill pill-blue">
                          ✓ {claim.completedSteps.filter(Boolean).length}/{claim.completedSteps.length} steps
                        </span>
                      )}
                      {deadline && deadline.bonusAppliedDb > 0 && (
                        <span className="pill pill-gold db-mono">+{deadline.bonusAppliedDb} early</span>
                      )}
                      {deadline && deadline.penaltyAppliedDb > 0 && (
                        <span className="pill pill-danger db-mono">−{deadline.penaltyAppliedDb} late</span>
                      )}
                      <span className="pill pill-muted">
                        {formatRelativeTime(claim.submittedAt ?? Date.now())}
                      </span>
                      {claim.photoUrl && !claim.photoExpired && (
                        <button
                          type="button"
                          className="pill pill-blue"
                          style={{ cursor: 'pointer', border: 'none' }}
                          onClick={() => setLightboxClaim(claim)}
                        >
                          <Camera size={11} aria-hidden="true" /> View Photo
                        </button>
                      )}
                      {claim.photoExpired && (
                        <span className="pill pill-muted">Photo expired (14d)</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => quickApproveClaim(claim)}
                  >
                    <Check size={14} aria-hidden="true" /> Approve ({suggested} DB)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openClaimReview(claim, 'approve')}
                  >
                    Adjust
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => openClaimReview(claim, 'reject')}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> Redo
                  </button>
                </div>
              </div>
            );
          })}

          {pendingRedemptions.map((red) => {
            const kid = data.kids[red.kidId];
            return (
              <div key={red.id} className="inbox-row kind-redemption">
                <div className="row-main">
                  <div className="row-icon">{red.rewardIcon}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-title">
                      {kid?.avatar} {kid?.name} wants {red.rewardTitle}
                    </div>
                    {red.kidNote && <div className="row-meta">“{red.kidNote}”</div>}
                    <div className="row-pills">
                      <span className="pill pill-gold db-mono">{formatDb(red.costDb)}</span>
                      <span className={`pill ${red.status === 'approved' ? 'pill-emerald' : 'pill-blue'}`}>
                        {red.status === 'approved' ? 'Approved — Fulfill' : 'Pending (DB Held)'}
                      </span>
                      <span className="pill pill-muted">{formatRelativeTime(red.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleRedemption(red, 'fulfill')}
                  >
                    <Check size={14} aria-hidden="true" /> {red.status === 'approved' ? 'Fulfill' : 'Approve & Fulfill'}
                  </button>
                  {red.status === 'pending' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleRedemption(red, 'approve')}
                    >
                      Approve Later
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleRedemption(red, 'decline')}
                  >
                    Refund
                  </button>
                </div>
              </div>
            );
          })}

          {pendingRequests.map((req) => {
            const fromKid = data.kids[req.fromKidId];
            const toKid = req.toKidId ? data.kids[req.toKidId] : null;
            return (
              <div key={req.id} className="inbox-row kind-request">
                <div className="row-main">
                  <div className="row-icon">{req.type === 'transfer' ? '💸' : '🤝'}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-title">
                      {req.type === 'transfer'
                        ? `${fromKid?.avatar} ${fromKid?.name} → ${toKid?.avatar} ${toKid?.name}`
                        : `${fromKid?.avatar} ${fromKid?.name} asked for an IOU`}
                    </div>
                    <div className="row-meta">“{req.note}”</div>
                    <div className="row-pills">
                      <span className="pill pill-purple db-mono">{formatDb(req.amountDb)}</span>
                      <span className="pill pill-muted">{req.type === 'transfer' ? 'Transfer' : 'IOU'}</span>
                      <span className="pill pill-muted">{formatRelativeTime(req.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleRequest(req, 'approve')}
                  >
                    <Check size={14} aria-hidden="true" /> Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleRequest(req, 'decline')}
                  >
                    Decline
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Manual Bonus / Fine / Spend Modal */}
      {manualKidId && (
        <div className="modal-backdrop" onClick={() => setManualKidId(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Adjust wallet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                Adjust {data.kids[manualKidId]?.avatar} {data.kids[manualKidId]?.name}’s Wallet
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setManualKidId(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-row-2">
                <div className="field">
                  <label>Type</label>
                  <select
                    value={manualType}
                    onChange={(e) => setManualType(e.target.value as ManualType)}
                  >
                    <option value="bonus">⭐ Bonus (+)</option>
                    <option value="gift">🎁 Gift (+)</option>
                    <option value="fine">⚠️ Fine / Deduction (−)</option>
                    <option value="custom_spend">🛍️ Custom Spend (−)</option>
                    <option value="iou_repay">↩️ IOU Repayment (−)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Amount (DB)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={manualAmt}
                    onChange={(e) => setManualAmt(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Reason / Note</label>
                <input
                  type="text"
                  placeholder="e.g. Helped sibling, attitude, etc."
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setManualKidId(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={submitManual}>
                Save Adjustment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Claim Review Modal */}
      {reviewClaim && (
        <div className="modal-backdrop" onClick={() => setReviewClaim(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={reviewMode === 'approve' ? 'Approve and adjust Dadbucks' : 'Send back for redo'}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {reviewMode === 'approve' ? 'Approve & Adjust DB' : 'Send Back for Redo'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setReviewClaim(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              {reviewMode === 'approve' && (
                <div className="field">
                  <label>Dadbucks to Award (DB)</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={reviewDb}
                    onChange={(e) => setReviewDb(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label>
                  {reviewMode === 'approve' ? 'Praise / Note (optional)' : 'Feedback for your child'}
                </label>
                {reviewMode === 'reject' && (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {REDO_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className={`filter-pill ${reviewNote === chip ? 'active' : ''}`}
                        onClick={() => setReviewNote(chip)}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  placeholder={
                    reviewMode === 'approve'
                      ? 'Great job!'
                      : 'e.g. Please wipe the counters too and mark done again.'
                  }
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setReviewClaim(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${reviewMode === 'approve' ? 'btn-primary' : 'btn-danger'}`}
                onClick={submitClaimReview}
              >
                {reviewMode === 'approve' ? 'Approve Chore' : 'Send Back'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pauseModalOpen && (
        <div className="modal-backdrop" onClick={() => setPauseModalOpen(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Enable family streak pause"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">🏖️ Family Streak Pause</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setPauseModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="hint-box">
                Pause daily streaks during travel, sick days, or family breaks. Kids keep their
                streaks without burning Streak Shields, and can still submit chores anytime.
              </div>
              <div className="flex flex-wrap gap-2 mb-3">
                {['Family Vacation', 'Sick Day', 'Holiday Break', 'Weekend Trip'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`filter-pill ${pauseReason === preset ? 'active' : ''}`}
                    onClick={() => setPauseReason(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="field">
                <label>Reason (optional — shown on family banner)</label>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="e.g. Camping Trip"
                  value={pauseReason}
                  onChange={(e) => setPauseReason(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setPauseModalOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pauseBusy}
                onClick={() => handleToggleStreakPause(true, pauseReason)}
              >
                {pauseBusy ? 'Saving...' : 'Pause Streaks Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {goalReviewKidId && data.kids[goalReviewKidId]?.customGoal && (
        <div className="modal-backdrop" onClick={() => setGoalReviewKidId(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Approve named big goal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                🎯 Approve {data.kids[goalReviewKidId].name}’s Named Big Goal
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setGoalReviewKidId(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="hint-box mb-3">
                <strong>
                  {data.kids[goalReviewKidId].customGoal!.icon}{' '}
                  {data.kids[goalReviewKidId].customGoal!.title}
                </strong>
                {data.kids[goalReviewKidId].customGoal!.retailPriceUsd
                  ? ` — Retail $${data.kids[goalReviewKidId].customGoal!.retailPriceUsd} (${data.kids[goalReviewKidId].customGoal!.rateDbPerUsd ?? 12} DB/$1)`
                  : ''}
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>Approved Target (DB)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={goalReviewTarget}
                    onChange={(e) => setGoalReviewTarget(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Parent Savings Match (0–50%)</label>
                  <input
                    type="number"
                    min={0}
                    max={MAX_PARENT_MATCH_PCT}
                    step={5}
                    value={goalReviewMatchPct}
                    onChange={(e) => setGoalReviewMatchPct(e.target.value)}
                  />
                </div>
              </div>
              {(() => {
                const t = Math.max(1, parseInt(goalReviewTarget, 10) || 1);
                const p = Math.min(50, Math.max(0, parseInt(goalReviewMatchPct, 10) || 0));
                const m = Math.round(t * (p / 100));
                const s = Math.max(1, t - m);
                return (
                  <div className="text-xs text-muted">
                    {p > 0
                      ? `${data.kids[goalReviewKidId].name} saves ${formatDb(s)} + you match ${formatDb(m)} when fulfilled.`
                      : `${data.kids[goalReviewKidId].name} saves the full ${formatDb(t)}.`}
                  </div>
                );
              })()}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setGoalReviewKidId(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={handleApproveGoal}>
                Approve Goal
              </button>
            </div>
          </div>
        </div>
      )}
      {lightboxClaim && lightboxClaim.photoUrl && (
        <div className="modal-backdrop" onClick={() => setLightboxClaim(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Chore photo proof"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                📸 Photo Proof — {data.chores[lightboxClaim.choreId]?.title ?? 'Chore'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setLightboxClaim(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <img
                src={lightboxClaim.photoUrl}
                alt={`Photo proof for ${data.chores[lightboxClaim.choreId]?.title ?? 'chore'}`}
                className="photo-lightbox-img"
              />
              {lightboxClaim.kidNote && (
                <div className="text-sm mt-2">“{lightboxClaim.kidNote}”</div>
              )}
              {lightboxClaim.photoExpiresAt && (
                <div className="text-xs text-muted mt-2">
                  {formatPhotoExpiryCountdown(lightboxClaim.photoExpiresAt)}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => setLightboxClaim(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {mintReviewOpen && (
        <SundayMintReviewModal
          data={data}
          adapter={adapter}
          onClose={() => setMintReviewOpen(false)}
        />
      )}
    </div>
  );
}
