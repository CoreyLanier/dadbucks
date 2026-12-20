import { useState } from 'react';
import { Check, Inbox, Minus, Plus, RotateCcw, ShoppingBag, Users, X } from 'lucide-react';
import { computeKidBalances } from '../../engine/balances';
import { evaluateDeadline } from '../../engine/chores';
import { formatDb, formatRelativeTime } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { ChoreClaim, KidRequest, LedgerEntryType, RedemptionRequest, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';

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
      showToast(
        res.newBadges.length > 0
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
      </div>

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
      </div>

      <div className="grid-2 mb-3">
        {kidSummaries.map(({ kidId, kid, balances: b }) => (
            <div key={kidId} className="card kid-treasury-card">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2" style={{ minWidth: 0, flex: 1 }}>
                  <div className="row-icon" style={{ borderColor: kid.color }}>
                    {kid.avatar}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="font-bold">{kid.name}</div>
                    <div className="text-xs text-muted">
                      {kid.streakCurrent}d streak · {b.weeklyChoresCompleted} chores/wk
                    </div>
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
      </div>

      {totalQueue === 0 ? (
        <div className="empty-state">All caught up! Zero pending approvals right now.</div>
      ) : (
        <div className="inbox-panel">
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
                      <span className="pill pill-emerald db-mono">+{formatDb(suggested)}</span>
                      {deadline && deadline.bonusAppliedDb > 0 && (
                        <span className="pill pill-gold db-mono">+{deadline.bonusAppliedDb} early</span>
                      )}
                      {deadline && deadline.penaltyAppliedDb > 0 && (
                        <span className="pill pill-danger db-mono">−{deadline.penaltyAppliedDb} late</span>
                      )}
                      <span className="pill pill-muted">
                        {formatRelativeTime(claim.submittedAt ?? Date.now())}
                      </span>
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
    </div>
  );
}
