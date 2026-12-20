import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock, Flag, Hourglass, X } from 'lucide-react';
import { getChoresForKid, type ChoreWithState } from '../../engine/chores';
import { formatDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';

interface KidChoresViewProps {
  data: RoomData;
  kidId: string;
  adapter: RoomDataAdapter;
}

export function KidChoresView({ data, kidId, adapter }: KidChoresViewProps) {
  const { showToast } = useToast();
  const [nowMs, setNowMs] = useState(Date.now());
  const [submitTarget, setSubmitTarget] = useState<ChoreWithState | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Refresh countdown timers every 30s
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const buckets = getChoresForKid(data, kidId, nowMs, data.settings.timeZone);

  const handleClaim = async (item: ChoreWithState) => {
    try {
      await adapter.claimBounty(item.chore.id, kidId);
      showToast(`You claimed "${item.chore.title}"! Mark it done when finished.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not claim bounty', 'error');
    }
  };

  const handleSubmit = async () => {
    if (!submitTarget) return;
    setBusy(true);
    try {
      const res = await adapter.submitChore(submitTarget.chore.id, kidId, note);
      if (res.autoApproved) {
        fireConfetti();
        showToast(
          `Woohoo! Auto-approved +${res.awardedDb} DB!${
            res.newBadges.length ? ` Unlocked ${res.newBadges.length} badge!` : ''
          }`,
          'gold'
        );
      } else {
        showToast('Sent to Parent for approval! Nice job!');
      }
      setSubmitTarget(null);
      setNote('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit chore', 'error');
    } finally {
      setBusy(false);
    }
  };

  const renderCard = (item: ChoreWithState, kind: 'mine' | 'bounty') => {
    const { chore, claim, deadline, claimedByOtherKidName } = item;
    const isRejected = claim?.status === 'rejected';
    const isClaimedByMe = kind === 'bounty' && claim?.kidId === kidId && claim?.status === 'claimed';

    return (
      <div
        key={chore.id}
        className={`card ${isRejected ? 'banner-danger' : ''}`}
        style={isRejected ? { borderColor: 'var(--danger)' } : undefined}
      >
        <div className="row-main">
          <div className="row-icon">{chore.icon}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="row-title">{chore.title}</div>
            {chore.description && <div className="row-meta">{chore.description}</div>}
            <div className="row-pills">
              <span className="pill pill-emerald">
                +{formatDb(deadline.hasDeadline ? deadline.effectiveValueDb : chore.valueDb)}
              </span>
              {deadline.hasDeadline && (
                <span
                  className={`pill ${
                    deadline.status === 'overdue' || deadline.status === 'expired'
                      ? 'pill-danger'
                      : deadline.status === 'due_soon'
                        ? 'pill-gold'
                        : 'pill-blue'
                  }`}
                >
                  <Clock size={11} /> {deadline.countdownLabel}
                </span>
              )}
              {deadline.bonusAppliedDb > 0 && (
                <span className="pill pill-gold">+{deadline.bonusAppliedDb} early bonus</span>
              )}
              {deadline.penaltyAppliedDb > 0 && (
                <span className="pill pill-danger">−{deadline.penaltyAppliedDb} late</span>
              )}
              {chore.autoApprove && <span className="pill pill-purple">Instant Pay ⚡</span>}
            </div>
            {isRejected && claim?.parentFeedback && (
              <div className="text-xs mt-2" style={{ color: 'var(--danger)', fontWeight: 700 }}>
                Parent feedback: “{claim.parentFeedback}”
              </div>
            )}
          </div>
        </div>

        <div className="mt-3">
          {claimedByOtherKidName ? (
            <span className="pill pill-muted">Claimed by {claimedByOtherKidName}</span>
          ) : deadline.status === 'expired' ? (
            <span className="pill pill-danger">Expired</span>
          ) : kind === 'bounty' && !isClaimedByMe && !isRejected ? (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-gold btn-sm"
                style={{ flex: 1 }}
                onClick={() => handleClaim(item)}
              >
                <Flag size={14} aria-hidden="true" /> Claim Bounty
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ flex: 1 }}
                onClick={() => {
                  setSubmitTarget(item);
                  setNote('');
                }}
              >
                <Check size={14} /> I Did It!
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-block btn-sm"
              onClick={() => {
                setSubmitTarget(item);
                setNote('');
              }}
            >
              <Check size={15} /> {isRejected ? 'Resubmit Chore' : 'I Did It!'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon" aria-hidden="true">
              <CheckCircle2 size={16} />
            </span>
            My Chores ({buckets.myChores.length})
          </h2>
          <p className="section-sub">Finish chores before the deadline to earn bonus Dadbucks!</p>
        </div>
      </div>
      {buckets.myChores.length === 0 ? (
        <div className="empty-state">All your personal chores are done! Check bounties below.</div>
      ) : (
        <div className="grid-chores">
          {buckets.myChores.map((item) => renderCard(item, 'mine'))}
        </div>
      )}

      {buckets.bounties.length > 0 && (
        <>
          <div className="section-header">
            <div>
              <h2 className="section-title">
                <span className="section-icon gold" aria-hidden="true">
                  <Flag size={15} />
                </span>
                Up for Grabs Bounties
              </h2>
              <p className="section-sub">First sibling to grab it gets to earn the Dadbucks!</p>
            </div>
          </div>
          <div className="grid-chores">
            {buckets.bounties.map((item) => renderCard(item, 'bounty'))}
          </div>
        </>
      )}

      {buckets.pendingApproval.length > 0 && (
        <>
          <div className="section-header">
            <h3 className="section-title">
              <span className="section-icon" aria-hidden="true">
                <Clock size={15} />
              </span>
              Waiting for Parent Approval
            </h3>
          </div>
          {buckets.pendingApproval.map((item) => (
            <div key={item.chore.id} className="list-row">
              <div className="row-main items-center">
                <div className="row-icon">{item.chore.icon}</div>
                <div>
                  <div className="row-title">{item.chore.title}</div>
                  {item.claim?.kidNote && (
                    <div className="row-meta">“{item.claim.kidNote}”</div>
                  )}
                </div>
              </div>
              <span className="pill pill-blue">Pending</span>
            </div>
          ))}
        </>
      )}

      {buckets.completed.length > 0 && (
        <>
          <div className="section-header">
            <h3 className="section-title">
              <span className="section-icon" aria-hidden="true">
                <CheckCircle2 size={15} />
              </span>
              Completed This Period
            </h3>
          </div>
          {buckets.completed.map((item) => (
            <div key={item.chore.id} className="list-row" style={{ opacity: 0.78 }}>
              <div className="row-main items-center">
                <div className="row-icon">{item.chore.icon}</div>
                <div className="row-title">{item.chore.title}</div>
              </div>
              <span className="pill pill-emerald">
                +{formatDb(item.claim?.awardedDb ?? item.chore.valueDb)}
              </span>
            </div>
          ))}
        </>
      )}

      {buckets.expired.length > 0 && (
        <>
          <div className="section-header">
            <h3 className="section-title">
              <span className="section-icon" aria-hidden="true">
                <Hourglass size={15} />
              </span>
              Expired
            </h3>
          </div>
          {buckets.expired.map((item) => (
            <div key={item.chore.id} className="list-row" style={{ opacity: 0.55 }}>
              <div className="row-main items-center">
                <div className="row-icon">{item.chore.icon}</div>
                <div className="row-title">{item.chore.title}</div>
              </div>
              <span className="pill pill-danger">Missed Deadline</span>
            </div>
          ))}
        </>
      )}

      {submitTarget && (
        <div className="modal-backdrop" onClick={() => setSubmitTarget(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={`Submit ${submitTarget.chore.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {submitTarget.chore.icon} {submitTarget.chore.title}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setSubmitTarget(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="hint-box">
                {submitTarget.chore.autoApprove
                  ? `⚡ Instant pay! You will earn +${formatDb(submitTarget.deadline.effectiveValueDb)} right away.`
                  : `Worth +${formatDb(submitTarget.deadline.effectiveValueDb)} once Parent approves!`}
              </div>
              <div className="field">
                <label>Add a note for Parent (optional)</label>
                <textarea
                  placeholder="e.g. All done and put away neatly!"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setSubmitTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSubmit}
                disabled={busy}
              >
                <Check size={15} /> {busy ? 'Sending...' : 'Confirm Done!'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
