import { Camera, Check, Inbox, RotateCcw, Target } from 'lucide-react';
import { evaluateDeadline } from '../../../engine/chores';
import { computeGoalMatchBreakdown } from '../../../engine/economy';
import { formatDb, formatRelativeTime } from '../../../engine/normalize';
import type { computeKidBalances } from '../../../engine/balances';
import type {
  ChoreClaim,
  KidProfile,
  KidRequest,
  RedemptionRequest,
  RoomData
} from '../../../types/dadbucks';

export interface KidTreasuryItem {
  kidId: string;
  kid: KidProfile;
  balances: ReturnType<typeof computeKidBalances>;
}

interface ApprovalInboxSectionProps {
  data: RoomData;
  totalQueue: number;
  hasPendingInbox: boolean;
  pendingClaims: ChoreClaim[];
  pendingClaimsTotalDb: number;
  pendingRedemptions: RedemptionRequest[];
  pendingRequests: KidRequest[];
  pendingGoalKids: KidTreasuryItem[];
  readyGoalKids: KidTreasuryItem[];
  batchBusy: boolean;
  onBatchApprove: () => void;
  onOpenGoalReview: (kidId: string) => void;
  onFulfillGoal: (kidId: string) => void;
  onQuickApproveClaim: (claim: ChoreClaim) => void;
  onOpenClaimReview: (claim: ChoreClaim, mode: 'approve' | 'reject') => void;
  onOpenPhotoLightbox: (claim: ChoreClaim) => void;
  onResolveRedemption: (
    red: RedemptionRequest,
    action: 'approve' | 'fulfill' | 'decline'
  ) => void;
  onResolveRequest: (req: KidRequest, action: 'approve' | 'decline') => void;
}

export function ApprovalInboxSection({
  data,
  totalQueue,
  hasPendingInbox,
  pendingClaims,
  pendingClaimsTotalDb,
  pendingRedemptions,
  pendingRequests,
  pendingGoalKids,
  readyGoalKids,
  batchBusy,
  onBatchApprove,
  onOpenGoalReview,
  onFulfillGoal,
  onQuickApproveClaim,
  onOpenClaimReview,
  onOpenPhotoLightbox,
  onResolveRedemption,
  onResolveRequest
}: ApprovalInboxSectionProps) {
  return (
    <>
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
            onClick={onBatchApprove}
          >
            <Check size={14} aria-hidden="true" />{' '}
            {batchBusy
              ? 'Approving...'
              : `Approve All Chores (${pendingClaims.length} · +${pendingClaimsTotalDb} DB)`}
          </button>
        )}
      </div>

      {!hasPendingInbox ? (
        <div className="empty-state mb-3">All caught up! Zero pending approvals right now.</div>
      ) : (
        <div className="inbox-panel mb-3">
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
                        <span className="pill pill-muted">
                          ${g.retailPriceUsd} ({g.rateDbPerUsd ?? 12} DB/$1)
                        </span>
                      )}
                      <span className="pill pill-blue">Needs Parent Approval</span>
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onOpenGoalReview(kidId)}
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
                      <span className="pill pill-emerald db-mono">
                        Kid share: {formatDb(br.kidShareDb)}
                      </span>
                      {br.matchDb > 0 && (
                        <span className="pill pill-gold db-mono">
                          Parent match: +{formatDb(br.matchDb)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onFulfillGoal(kidId)}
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
                          ✓ {claim.completedSteps.filter(Boolean).length}/
                          {claim.completedSteps.length} steps
                        </span>
                      )}
                      {deadline && deadline.bonusAppliedDb > 0 && (
                        <span className="pill pill-gold db-mono">
                          +{deadline.bonusAppliedDb} early
                        </span>
                      )}
                      {deadline && deadline.penaltyAppliedDb > 0 && (
                        <span className="pill pill-danger db-mono">
                          −{deadline.penaltyAppliedDb} late
                        </span>
                      )}
                      <span className="pill pill-muted">
                        {formatRelativeTime(claim.submittedAt ?? Date.now())}
                      </span>
                      {claim.photoUrl && !claim.photoExpired && (
                        <button
                          type="button"
                          className="pill pill-blue"
                          aria-label={`View photo proof for ${chore?.title ?? 'chore'}`}
                          style={{ cursor: 'pointer', border: 'none' }}
                          onClick={() => onOpenPhotoLightbox(claim)}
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
                    onClick={() => onQuickApproveClaim(claim)}
                  >
                    <Check size={14} aria-hidden="true" /> Approve ({suggested} DB)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenClaimReview(claim, 'approve')}
                  >
                    Adjust
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onOpenClaimReview(claim, 'reject')}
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
                      <span
                        className={`pill ${
                          red.status === 'approved' ? 'pill-emerald' : 'pill-blue'
                        }`}
                      >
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
                    onClick={() => onResolveRedemption(red, 'fulfill')}
                  >
                    <Check size={14} aria-hidden="true" />{' '}
                    {red.status === 'approved' ? 'Fulfill' : 'Approve & Fulfill'}
                  </button>
                  {red.status === 'pending' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onResolveRedemption(red, 'approve')}
                    >
                      Approve Later
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onResolveRedemption(red, 'decline')}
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
                      <span className="pill pill-muted">
                        {req.type === 'transfer' ? 'Transfer' : 'IOU'}
                      </span>
                      <span className="pill pill-muted">{formatRelativeTime(req.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <div className="inbox-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onResolveRequest(req, 'approve')}
                  >
                    <Check size={14} aria-hidden="true" /> Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onResolveRequest(req, 'decline')}
                  >
                    Decline
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
