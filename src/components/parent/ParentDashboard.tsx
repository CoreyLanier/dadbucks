import { lazy, Suspense, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  ChevronDown,
  ChevronUp,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  ShoppingBag,
  Users
} from 'lucide-react';
import { computeKidBalances } from '../../engine/balances';
import { evaluateDeadline } from '../../engine/chores';
import {
  computeEconomyHealth,
  computeGoalMatchBreakdown,
  MAX_PARENT_MATCH_PCT
} from '../../engine/economy';
import { formatDb, formatRelativeTime } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { ChoreClaim, KidRequest, RedemptionRequest, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { FamilyQuestCard } from '../shared/FamilyQuestCard';
import { MysteryBountyCard } from '../shared/MysteryBountyCard';
import { ApprovalInboxSection } from './dashboard/ApprovalInboxSection';
import { ParentDashboardModals, type ManualType } from './dashboard/ParentDashboardModals';

const EconomyHealthPanel = lazy(() =>
  import('./EconomyHealthPanel').then((m) => ({ default: m.EconomyHealthPanel }))
);
const SundayMintReviewModal = lazy(() =>
  import('./SundayMintReviewModal').then((m) => ({ default: m.SundayMintReviewModal }))
);

interface ParentDashboardProps {
  data: RoomData;
  adapter: RoomDataAdapter;
}

export function ParentDashboard({ data, adapter }: ParentDashboardProps) {
  const { showToast } = useToast();

  const [manualKidId, setManualKidId] = useState<string | null>(null);
  const [manualType, setManualType] = useState<ManualType>('bonus');
  const [manualAmt, setManualAmt] = useState('5');
  const [manualNote, setManualNote] = useState('');

  const [reviewClaim, setReviewClaim] = useState<ChoreClaim | null>(null);
  const [reviewMode, setReviewMode] = useState<'approve' | 'reject'>('approve');
  const [reviewDb, setReviewDb] = useState('0');
  const [reviewNote, setReviewNote] = useState('');

  const [pauseModalOpen, setPauseModalOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState('');
  const [pauseBusy, setPauseBusy] = useState(false);

  const [handoffEditing, setHandoffEditing] = useState(false);
  const [handoffDraft, setHandoffDraft] = useState(data.settings.parentHandoffNote ?? '');
  const [batchBusy, setBatchBusy] = useState(false);

  const [economyOpen, setEconomyOpen] = useState(false);

  const [goalReviewKidId, setGoalReviewKidId] = useState<string | null>(null);
  const [goalReviewTarget, setGoalReviewTarget] = useState('300');
  const [goalReviewMatchPct, setGoalReviewMatchPct] = useState('10');

  const [lightboxClaim, setLightboxClaim] = useState<ChoreClaim | null>(null);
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
      ? evaluateDeadline(chore, claim.submittedAt ?? Date.now(), data.settings.timeZone)
          .effectiveValueDb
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
      ? evaluateDeadline(chore, claim.submittedAt ?? Date.now(), data.settings.timeZone)
          .effectiveValueDb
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

  const handleRedemption = async (
    red: RedemptionRequest,
    action: 'approve' | 'fulfill' | 'decline'
  ) => {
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
    return (
      sum +
      (ch
        ? evaluateDeadline(ch, c.submittedAt ?? Date.now(), data.settings.timeZone).effectiveValueDb
        : 1)
    );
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

  const hasPendingInbox =
    totalQueue > 0 || pendingGoalKids.length > 0 || readyGoalKids.length > 0;

  const inboxNode = (
    <ApprovalInboxSection
      data={data}
      totalQueue={totalQueue}
      hasPendingInbox={hasPendingInbox}
      pendingClaims={pendingClaims}
      pendingClaimsTotalDb={pendingClaimsTotalDb}
      pendingRedemptions={pendingRedemptions}
      pendingRequests={pendingRequests}
      pendingGoalKids={pendingGoalKids}
      readyGoalKids={readyGoalKids}
      batchBusy={batchBusy}
      onBatchApprove={handleBatchApprove}
      onOpenGoalReview={openGoalReview}
      onFulfillGoal={handleFulfillGoal}
      onQuickApproveClaim={quickApproveClaim}
      onOpenClaimReview={openClaimReview}
      onOpenPhotoLightbox={setLightboxClaim}
      onResolveRedemption={handleRedemption}
      onResolveRequest={handleRequest}
    />
  );

  const familyTreasuryNode = (
    <>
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
                <div
                  className={`row-icon avatar-frame-${kid.avatarFrame ?? 'none'}`}
                  style={{ borderColor: kid.color }}
                >
                  {kid.avatar}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="font-bold">{kid.name}</div>
                  <div className="text-xs text-muted">
                    {kid.streakCurrent}d streak · 🛡️ {kid.streakShields ?? 0}/2 ·{' '}
                    {b.weeklyChoresCompleted} chores/wk
                  </div>
                  {b.outstandingIouDb > 0 && (
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                      <span className="pill pill-danger db-mono">
                        IOU Owed: {formatDb(b.outstandingIouDb)}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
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
    </>
  );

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
          <span className="kpi-label">
            <span>Economy</span>
            {economyOpen ? (
              <ChevronUp size={13} aria-hidden="true" />
            ) : (
              <ChevronDown size={13} aria-hidden="true" />
            )}
          </span>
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

      {economyOpen && (
        <Suspense fallback={<div className="card-subtle mb-3 text-xs text-muted">Loading economy monitor…</div>}>
          <EconomyHealthPanel data={data} adapter={adapter} />
        </Suspense>
      )}

      {hasPendingInbox ? (
        <>
          {inboxNode}
          {familyTreasuryNode}
        </>
      ) : (
        <>
          {familyTreasuryNode}
          {inboxNode}
        </>
      )}

      <div className="events-grid">
        <FamilyQuestCard data={data} role="parent" adapter={adapter} />
        <MysteryBountyCard data={data} role="parent" adapter={adapter} />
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
              <button type="button" className="btn btn-sm" onClick={() => setHandoffEditing(false)}>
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

      <ParentDashboardModals
        data={data}
        manualKidId={manualKidId}
        manualType={manualType}
        manualAmt={manualAmt}
        manualNote={manualNote}
        onChangeManualType={setManualType}
        onChangeManualAmt={setManualAmt}
        onChangeManualNote={setManualNote}
        onCloseManual={() => setManualKidId(null)}
        onSubmitManual={submitManual}
        reviewClaim={reviewClaim}
        reviewMode={reviewMode}
        reviewDb={reviewDb}
        reviewNote={reviewNote}
        onChangeReviewDb={setReviewDb}
        onChangeReviewNote={setReviewNote}
        onCloseReview={() => setReviewClaim(null)}
        onSubmitReview={submitClaimReview}
        pauseModalOpen={pauseModalOpen}
        pauseReason={pauseReason}
        pauseBusy={pauseBusy}
        onChangePauseReason={setPauseReason}
        onClosePause={() => setPauseModalOpen(false)}
        onConfirmPause={() => handleToggleStreakPause(true, pauseReason)}
        goalReviewKidId={goalReviewKidId}
        goalReviewTarget={goalReviewTarget}
        goalReviewMatchPct={goalReviewMatchPct}
        onChangeGoalReviewTarget={setGoalReviewTarget}
        onChangeGoalReviewMatchPct={setGoalReviewMatchPct}
        onCloseGoalReview={() => setGoalReviewKidId(null)}
        onApproveGoal={handleApproveGoal}
        lightboxClaim={lightboxClaim}
        onCloseLightbox={() => setLightboxClaim(null)}
      />

      {mintReviewOpen && (
        <Suspense fallback={null}>
          <SundayMintReviewModal
            data={data}
            adapter={adapter}
            onClose={() => setMintReviewOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
