import { X } from 'lucide-react';
import { MAX_PARENT_MATCH_PCT } from '../../../engine/economy';
import { formatDb } from '../../../engine/normalize';
import type { ChoreClaim, LedgerEntryType, RoomData } from '../../../types/dadbucks';
import { formatPhotoExpiryCountdown } from '../../../utils/imageCompress';

export type ManualType = Extract<
  LedgerEntryType,
  'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'
>;

const REDO_CHIPS = [
  'Check the floor',
  'Dirty clothes in hamper',
  'Almost there — finish last step!',
  'Wipe counters too',
  'Double-check checklist'
];

interface ParentDashboardModalsProps {
  data: RoomData;
  manualKidId: string | null;
  manualType: ManualType;
  manualAmt: string;
  manualNote: string;
  onChangeManualType: (next: ManualType) => void;
  onChangeManualAmt: (next: string) => void;
  onChangeManualNote: (next: string) => void;
  onCloseManual: () => void;
  onSubmitManual: () => void;

  reviewClaim: ChoreClaim | null;
  reviewMode: 'approve' | 'reject';
  reviewDb: string;
  reviewNote: string;
  onChangeReviewDb: (next: string) => void;
  onChangeReviewNote: (next: string) => void;
  onCloseReview: () => void;
  onSubmitReview: () => void;

  pauseModalOpen: boolean;
  pauseReason: string;
  pauseBusy: boolean;
  onChangePauseReason: (next: string) => void;
  onClosePause: () => void;
  onConfirmPause: () => void;

  goalReviewKidId: string | null;
  goalReviewTarget: string;
  goalReviewMatchPct: string;
  onChangeGoalReviewTarget: (next: string) => void;
  onChangeGoalReviewMatchPct: (next: string) => void;
  onCloseGoalReview: () => void;
  onApproveGoal: () => void;

  lightboxClaim: ChoreClaim | null;
  onCloseLightbox: () => void;
}

export function ParentDashboardModals({
  data,
  manualKidId,
  manualType,
  manualAmt,
  manualNote,
  onChangeManualType,
  onChangeManualAmt,
  onChangeManualNote,
  onCloseManual,
  onSubmitManual,
  reviewClaim,
  reviewMode,
  reviewDb,
  reviewNote,
  onChangeReviewDb,
  onChangeReviewNote,
  onCloseReview,
  onSubmitReview,
  pauseModalOpen,
  pauseReason,
  pauseBusy,
  onChangePauseReason,
  onClosePause,
  onConfirmPause,
  goalReviewKidId,
  goalReviewTarget,
  goalReviewMatchPct,
  onChangeGoalReviewTarget,
  onChangeGoalReviewMatchPct,
  onCloseGoalReview,
  onApproveGoal,
  lightboxClaim,
  onCloseLightbox
}: ParentDashboardModalsProps) {
  return (
    <>
      {manualKidId && (
        <div className="modal-backdrop" onClick={onCloseManual}>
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
              <button type="button" className="icon-btn" aria-label="Close" onClick={onCloseManual}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-row-2">
                <div className="field">
                  <label>Type</label>
                  <select
                    value={manualType}
                    onChange={(e) => onChangeManualType(e.target.value as ManualType)}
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
                    onChange={(e) => onChangeManualAmt(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Reason / Note</label>
                <input
                  type="text"
                  placeholder="e.g. Helped sibling, attitude, etc."
                  value={manualNote}
                  onChange={(e) => onChangeManualNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={onCloseManual}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={onSubmitManual}>
                Save Adjustment
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewClaim && (
        <div className="modal-backdrop" onClick={onCloseReview}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={
              reviewMode === 'approve' ? 'Approve and adjust Dadbucks' : 'Send back for redo'
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {reviewMode === 'approve' ? 'Approve & Adjust DB' : 'Send Back for Redo'}
              </h3>
              <button type="button" className="icon-btn" aria-label="Close" onClick={onCloseReview}>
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
                    onChange={(e) => onChangeReviewDb(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label>
                  {reviewMode === 'approve'
                    ? 'Praise / Note (optional)'
                    : 'Feedback for your child'}
                </label>
                {reviewMode === 'reject' && (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {REDO_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className={`filter-pill ${reviewNote === chip ? 'active' : ''}`}
                        onClick={() => onChangeReviewNote(chip)}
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
                  onChange={(e) => onChangeReviewNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={onCloseReview}>
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${reviewMode === 'approve' ? 'btn-primary' : 'btn-danger'}`}
                onClick={onSubmitReview}
              >
                {reviewMode === 'approve' ? 'Approve Chore' : 'Send Back'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pauseModalOpen && (
        <div className="modal-backdrop" onClick={onClosePause}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Enable family streak pause"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">🏖️ Family Streak Pause</h3>
              <button type="button" className="icon-btn" aria-label="Close" onClick={onClosePause}>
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
                    onClick={() => onChangePauseReason(preset)}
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
                  onChange={(e) => onChangePauseReason(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={onClosePause}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pauseBusy}
                onClick={onConfirmPause}
              >
                {pauseBusy ? 'Saving...' : 'Pause Streaks Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {goalReviewKidId && data.kids[goalReviewKidId]?.customGoal && (
        <div className="modal-backdrop" onClick={onCloseGoalReview}>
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
                onClick={onCloseGoalReview}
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
                    onChange={(e) => onChangeGoalReviewTarget(e.target.value)}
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
                    onChange={(e) => onChangeGoalReviewMatchPct(e.target.value)}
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
              <button type="button" className="btn" onClick={onCloseGoalReview}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={onApproveGoal}>
                Approve Goal
              </button>
            </div>
          </div>
        </div>
      )}

      {lightboxClaim && lightboxClaim.photoUrl && (
        <div className="modal-backdrop" onClick={onCloseLightbox}>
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
                onClick={onCloseLightbox}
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
              {lightboxClaim.kidNote && <div className="text-sm mt-2">“{lightboxClaim.kidNote}”</div>}
              {lightboxClaim.photoExpiresAt && (
                <div className="text-xs text-muted mt-2">
                  {formatPhotoExpiryCountdown(lightboxClaim.photoExpiresAt)}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary btn-block" onClick={onCloseLightbox}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
