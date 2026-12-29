import { useEffect, useState } from 'react';
import { Camera, Check, CheckCircle2, Clock, Flag, Hourglass, Trash2, Undo2, Volume2, X } from 'lucide-react';
import { getChoresForKid, getZonedParts, type ChoreWithState } from '../../engine/chores';
import { formatDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RoomData, RoutineSlot } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';
import { compressProofPhoto, PHOTO_PROOF_RETENTION_DAYS, type CompressedPhotoResult } from '../../utils/imageCompress';
import { isSpeechSupported, speakText } from '../../utils/speech';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { ROUTINE_SLOT_META, RoutineRunnerModal } from './RoutineRunnerModal';
import { MysteryBountyCard } from '../shared/MysteryBountyCard';

interface KidChoresViewProps {
  data: RoomData;
  kidId: string;
  adapter: RoomDataAdapter;
}

const CHECKLIST_STORAGE_PREFIX = 'dadbucks_checklist_v1:';

function loadChecklistProgress(claimId: string, length: number): boolean[] {
  try {
    const raw = localStorage.getItem(`${CHECKLIST_STORAGE_PREFIX}${claimId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from({ length }, (_, i) => Boolean(parsed[i]));
      }
    }
  } catch {
    // ignore storage errors
  }
  return Array.from({ length }, () => false);
}

function saveChecklistProgress(claimId: string, steps: boolean[]): void {
  try {
    localStorage.setItem(`${CHECKLIST_STORAGE_PREFIX}${claimId}`, JSON.stringify(steps));
  } catch {
    // ignore storage errors
  }
}

function clearChecklistProgress(claimId: string): void {
  try {
    localStorage.removeItem(`${CHECKLIST_STORAGE_PREFIX}${claimId}`);
  } catch {
    // ignore storage errors
  }
}

export function KidChoresView({ data, kidId, adapter }: KidChoresViewProps) {
  const { showToast } = useToast();
  const [nowMs, setNowMs] = useState(Date.now());
  const [submitTarget, setSubmitTarget] = useState<ChoreWithState | null>(null);
  const [note, setNote] = useState('');
  const [photoDraft, setPhotoDraft] = useState<CompressedPhotoResult | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean[]>>({});
  const [activeRoutine, setActiveRoutine] = useState<RoutineSlot | null>(null);

  useEscapeKey(() => {
    if (submitTarget) setSubmitTarget(null);
  }, Boolean(submitTarget));

  const kid = data.kids[kidId];
  const isJunior = kid?.uiMode === 'junior';
  const speechReady = isSpeechSupported();

  // Refresh countdown timers every 30s
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const buckets = getChoresForKid(data, kidId, nowMs, data.settings.timeZone);
  const routineBuckets: Record<RoutineSlot, ChoreWithState[]> = {
    morning: buckets.myChores.filter((i) => i.chore.routineSlot === 'morning'),
    after_school: buckets.myChores.filter((i) => i.chore.routineSlot === 'after_school'),
    bedtime: buckets.myChores.filter((i) => i.chore.routineSlot === 'bedtime')
  };
  const localHour = getZonedParts(nowMs, data.settings.timeZone).hour;
  const preferredOrder: RoutineSlot[] =
    localHour < 12
      ? ['morning', 'after_school', 'bedtime']
      : localHour < 18
        ? ['after_school', 'bedtime', 'morning']
        : ['bedtime', 'after_school', 'morning'];
  const openRoutineSlots = preferredOrder.filter((slot) => routineBuckets[slot].length > 0);

  const handleUndoPending = async (claimId: string) => {
    try {
      await adapter.undoPendingChoreClaim(claimId, kidId);
      showToast('Submission undone — back in your chore list!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not undo', 'error');
    }
  };

  const handleRoutineSubmit = async (item: ChoreWithState, steps?: boolean[]) => {
    const res = await adapter.submitChore(item.chore.id, kidId, undefined, steps);
    clearChecklistProgress(item.claimId);
    setCheckedMap((prev) => {
      const next = { ...prev };
      delete next[item.claimId];
      return next;
    });
    if (res.autoApproved) {
      showToast(
        (res.awardedDb ?? 0) === 0
          ? `${item.chore.title} complete! Streak updated!`
          : `Auto-approved +${res.awardedDb} DB for ${item.chore.title}!`,
        'gold'
      );
    } else {
      showToast(`Sent ${item.chore.title} for approval!`);
    }
  };

  const getStepsForItem = (item: ChoreWithState): boolean[] => {
    const len = item.chore.checklist?.length ?? 0;
    if (len === 0) return [];
    const existing = checkedMap[item.claimId];
    if (existing && existing.length === len) return existing;
    return loadChecklistProgress(item.claimId, len);
  };

  const toggleStep = (item: ChoreWithState, stepIdx: number) => {
    const current = getStepsForItem(item);
    const next = current.map((val, idx) => (idx === stepIdx ? !val : val));
    saveChecklistProgress(item.claimId, next);
    setCheckedMap((prev) => ({ ...prev, [item.claimId]: next }));
  };

  const handleClaim = async (item: ChoreWithState) => {
    try {
      await adapter.claimBounty(item.chore.id, kidId);
      showToast(`You claimed "${item.chore.title}"! Mark it done when finished.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not claim bounty', 'error');
    }
  };

  const handlePhotoPick = async (file: File | null) => {
    if (!file) return;
    setPhotoBusy(true);
    try {
      const compressed = await compressProofPhoto(file);
      setPhotoDraft(compressed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not process photo', 'error');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSubmit = async () => {
    if (!submitTarget) return;
    const steps = submitTarget.chore.checklist?.length ? getStepsForItem(submitTarget) : undefined;
    setBusy(true);
    try {
      let photoProof;
      if (photoDraft && adapter.uploadChoreProofPhoto) {
        photoProof = await adapter.uploadChoreProofPhoto(
          submitTarget.chore.id,
          kidId,
          photoDraft.blob,
          photoDraft.dataUrl
        );
      }
      const res = await adapter.submitChore(submitTarget.chore.id, kidId, note, steps, photoProof);
      clearChecklistProgress(submitTarget.claimId);
      setCheckedMap((prev) => {
        const next = { ...prev };
        delete next[submitTarget.claimId];
        return next;
      });
      if (res.autoApproved) {
        fireConfetti();
        const extras: string[] = [];
        if (res.shieldUsed) extras.push('🛡️ Streak Shield saved your streak!');
        if (res.shieldEarned) extras.push('🛡️ Earned a Streak Shield!');
        if (res.newBadges.length) extras.push(`Unlocked ${res.newBadges.length} badge!`);
        const extraSuffix = extras.length ? ` ${extras.join(' ')}` : '';
        showToast(
          (res.awardedDb ?? 0) === 0
            ? `Habit complete! Streak updated!${extraSuffix}`
            : `Woohoo! Auto-approved +${res.awardedDb} DB!${extraSuffix}`,
          'gold'
        );
      } else {
        showToast('Sent to Parent for approval! Nice job!');
      }
      setSubmitTarget(null);
      setNote('');
      setPhotoDraft(null);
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
    const checklist = chore.checklist ?? [];
    const hasChecklist = checklist.length > 0 && !claimedByOtherKidName && deadline.status !== 'expired';
    const stepStates = hasChecklist ? getStepsForItem(item) : [];
    const doneStepsCount = stepStates.filter(Boolean).length;
    const remainingSteps = checklist.length - doneStepsCount;
    const checklistReady = !hasChecklist || remainingSteps === 0;

    return (
      <div
        key={chore.id}
        className={`card ${isRejected ? 'banner-danger' : ''}`}
        style={isRejected ? { borderColor: 'var(--danger)' } : undefined}
      >
        <div className="row-main">
          <div className="row-icon">{chore.icon}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="flex items-center justify-between gap-2">
              <div className="row-title">{chore.title}</div>
              {isJunior && speechReady && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Read ${chore.title} aloud`}
                  title="Read to me"
                  onClick={() => {
                    const text = [
                      chore.title,
                      checklist.length > 0 ? `Steps: ${checklist.join('. ')}` : chore.description ?? ''
                    ]
                      .filter(Boolean)
                      .join('. ');
                    speakText(text);
                  }}
                >
                  <Volume2 size={18} />
                </button>
              )}
            </div>
            {chore.description && <div className="row-meta">{chore.description}</div>}
            <div className="row-pills">
              {(() => {
                const displayDb = deadline.hasDeadline ? deadline.effectiveValueDb : chore.valueDb;
                return displayDb === 0 ? (
                  <span className="pill pill-muted">Family Habit ✓</span>
                ) : (
                  <span className="pill pill-emerald">+{formatDb(displayDb)}</span>
                );
              })()}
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
              {chore.requirePhotoProof && <span className="pill pill-blue">📸 Photo Proof</span>}
              {hasChecklist && (
                <span className={`pill ${checklistReady ? 'pill-emerald' : 'pill-blue'}`}>
                  {checklistReady
                    ? `✓ All ${checklist.length} steps done`
                    : `${doneStepsCount}/${checklist.length} steps`}
                </span>
              )}
            </div>
            {isRejected && claim?.parentFeedback && (
              <div className="text-xs mt-2" style={{ color: 'var(--danger)', fontWeight: 700 }}>
                Parent feedback: “{claim.parentFeedback}”
              </div>
            )}
          </div>
        </div>

        {hasChecklist && (
          <div className="checklist-list" role="group" aria-label={`${chore.title} checklist`}>
            {checklist.map((step, idx) => {
              const checked = Boolean(stepStates[idx]);
              return (
                <button
                  key={`${chore.id}-step-${idx}`}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  className={`checklist-item ${checked ? 'checked' : ''}`}
                  onClick={() => toggleStep(item, idx)}
                >
                  <span className="checklist-box" aria-hidden="true">
                    {checked && <Check size={13} strokeWidth={3} />}
                  </span>
                  <span className="checklist-label">{step}</span>
                </button>
              );
            })}
          </div>
        )}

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
                disabled={!checklistReady}
                onClick={() => {
                  setSubmitTarget(item);
                  setNote('');
                  setPhotoDraft(null);
                }}
              >
                <Check size={14} /> {checklistReady ? 'I Did It!' : `${remainingSteps} left`}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-block btn-sm"
              disabled={!checklistReady}
              onClick={() => {
                setSubmitTarget(item);
                setNote('');
              }}
            >
              <Check size={15} />{' '}
              {!checklistReady
                ? `Finish ${remainingSteps} more ${remainingSteps === 1 ? 'step' : 'steps'}`
                : isRejected
                  ? 'Resubmit Chore'
                  : 'I Did It!'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <MysteryBountyCard data={data} role="kid" kidId={kidId} adapter={adapter} />
      {openRoutineSlots.length > 0 && (
        <div className="routine-hero mb-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div className="font-bold">
                {ROUTINE_SLOT_META[openRoutineSlots[0]].icon}{' '}
                {ROUTINE_SLOT_META[openRoutineSlots[0]].label} Ready
              </div>
              <div className="text-xs text-muted">
                Step-by-step focus mode for {routineBuckets[openRoutineSlots[0]].length}{' '}
                {routineBuckets[openRoutineSlots[0]].length === 1 ? 'routine' : 'routines'}.
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              {openRoutineSlots.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  className={`btn btn-sm ${slot === openRoutineSlots[0] ? 'btn-primary' : ''}`}
                  onClick={() => setActiveRoutine(slot)}
                >
                  {ROUTINE_SLOT_META[slot].icon} {ROUTINE_SLOT_META[slot].cta}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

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
              <div className="flex items-center gap-2">
                <span className="pill pill-blue">Pending</span>
                {item.claim && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleUndoPending(item.claim!.id)}
                    title="Undo submission"
                  >
                    <Undo2 size={13} aria-hidden="true" /> Undo
                  </button>
                )}
              </div>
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
              {(() => {
                const earnedDb = item.claim?.awardedDb ?? item.chore.valueDb;
                return earnedDb === 0 ? (
                  <span className="pill pill-muted">Habit Done ✓</span>
                ) : (
                  <span className="pill pill-emerald">+{formatDb(earnedDb)}</span>
                );
              })()}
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
                {submitTarget.deadline.effectiveValueDb === 0
                  ? 'Family baseline habit — counts toward your daily streak & chore count!'
                  : submitTarget.chore.autoApprove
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
              {adapter.uploadChoreProofPhoto && (
                <div className="field">
                  <label>
                    📸 Photo Proof ({submitTarget.chore.requirePhotoProof ? 'recommended' : 'optional'} — auto-deletes in {PHOTO_PROOF_RETENTION_DAYS} days)
                  </label>
                  {photoDraft ? (
                    <div className="photo-proof-preview">
                      <img src={photoDraft.dataUrl} alt="Chore proof preview" />
                      <div className="flex items-center justify-between gap-2 mt-2">
                        <span className="text-xs text-muted db-mono">
                          Compressed · {Math.max(1, Math.round(photoDraft.byteSize / 1024))} KB
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => setPhotoDraft(null)}
                        >
                          <Trash2 size={13} aria-hidden="true" /> Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="photo-upload-btn">
                      <Camera size={16} aria-hidden="true" />
                      <span>{photoBusy ? 'Compressing photo...' : 'Take or Choose Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={photoBusy}
                        onChange={(e) => void handlePhotoPick(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  )}
                </div>
              )}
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
      {activeRoutine && (
        <RoutineRunnerModal
          slot={activeRoutine}
          items={routineBuckets[activeRoutine]}
          isJunior={Boolean(isJunior)}
          onSubmitItem={handleRoutineSubmit}
          onClose={() => setActiveRoutine(null)}
        />
      )}
    </div>
  );
}
