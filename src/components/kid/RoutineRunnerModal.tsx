import { useState } from 'react';
import { Check, Volume2, X } from 'lucide-react';
import type { ChoreWithState } from '../../engine/chores';
import { formatDb } from '../../engine/normalize';
import type { RoutineSlot } from '../../types/dadbucks';
import { isSpeechSupported, speakText } from '../../utils/speech';
import { fireConfetti } from '../../utils/celebrate';
import { useEscapeKey } from '../../utils/useEscapeKey';

export const ROUTINE_SLOT_META: Record<RoutineSlot, { label: string; icon: string; cta: string }> = {
  morning: { label: 'Morning Launch', icon: '🚀', cta: 'Start Morning Launch' },
  after_school: { label: 'After-School Routine', icon: '📚', cta: 'Start After-School' },
  bedtime: { label: 'Bedtime Reset', icon: '🌙', cta: 'Start Bedtime Reset' }
};

interface RoutineRunnerModalProps {
  slot: RoutineSlot;
  items: ChoreWithState[];
  isJunior: boolean;
  onSubmitItem: (item: ChoreWithState, steps?: boolean[]) => Promise<void>;
  onClose: () => void;
}

export function RoutineRunnerModal({
  slot,
  items,
  isJunior,
  onSubmitItem,
  onClose
}: RoutineRunnerModalProps) {
  const [index, setIndex] = useState(0);
  const [stepChecks, setStepChecks] = useState<Record<string, boolean[]>>({});
  const [busy, setBusy] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  useEscapeKey(onClose);

  const meta = ROUTINE_SLOT_META[slot];
  const current = items[index];
  const finished = !current || index >= items.length;
  const pct = items.length > 0 ? Math.round((Math.min(index, items.length) / items.length) * 100) : 100;

  if (finished) {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div
          className="modal-card routine-runner"
          role="dialog"
          aria-modal="true"
          aria-label={`${meta.label} complete`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-body" style={{ textAlign: 'center', padding: '28px 20px' }}>
            <div style={{ fontSize: '3.5rem', marginBottom: 8 }}>{meta.icon}</div>
            <h2 className="modal-title" style={{ justifyContent: 'center', fontSize: '1.4rem' }}>
              {meta.label} Complete!
            </h2>
            <p className="text-sm text-muted mt-2">
              Awesome job finishing {doneCount} {doneCount === 1 ? 'routine' : 'routines'}!
            </p>
            <button type="button" className="btn btn-primary btn-block mt-3" onClick={onClose}>
              Back to My Chores
            </button>
          </div>
        </div>
      </div>
    );
  }

  const checklist = current.chore.checklist ?? [];
  const steps =
    stepChecks[current.claimId] ?? Array.from({ length: checklist.length }, () => false);
  const remaining = checklist.length - steps.filter(Boolean).length;
  const ready = checklist.length === 0 || remaining === 0;
  const displayDb = current.deadline.hasDeadline
    ? current.deadline.effectiveValueDb
    : current.chore.valueDb;

  const toggleStep = (i: number) => {
    const next = steps.map((val, idx) => (idx === i ? !val : val));
    setStepChecks((prev) => ({ ...prev, [current.claimId]: next }));
  };

  const handleFinishStep = async () => {
    setBusy(true);
    try {
      await onSubmitItem(current, checklist.length > 0 ? steps : undefined);
      setDoneCount((c) => c + 1);
      if (index + 1 >= items.length) {
        fireConfetti();
      }
      setIndex((i) => i + 1);
    } finally {
      setBusy(false);
    }
  };

  const readCurrent = () => {
    const parts = [current.chore.title];
    if (checklist.length > 0) parts.push(`Steps: ${checklist.join('. ')}`);
    else if (current.chore.description) parts.push(current.chore.description);
    speakText(parts.join('. '));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card routine-runner"
        role="dialog"
        aria-modal="true"
        aria-label={meta.label}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">
            {meta.icon} {meta.label} ({index + 1}/{items.length})
          </h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="progress-track mb-3">
            <div className="progress-fill gold" style={{ width: `${pct}%` }} />
          </div>

          <div className="flex items-center gap-3 mb-3">
            <div className="row-icon" style={{ width: 52, height: 52, fontSize: '1.7rem' }}>
              {current.chore.icon}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="font-bold" style={{ fontSize: isJunior ? '1.25rem' : '1.1rem' }}>
                {current.chore.title}
              </div>
              <div className="row-pills mt-1">
                {displayDb === 0 ? (
                  <span className="pill pill-muted">Family Habit ✓</span>
                ) : (
                  <span className="pill pill-emerald">+{formatDb(displayDb)}</span>
                )}
                {current.chore.autoApprove && <span className="pill pill-purple">Instant Pay ⚡</span>}
              </div>
            </div>
            {isSpeechSupported() && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Read aloud"
                title="Read aloud"
                onClick={readCurrent}
              >
                <Volume2 size={20} />
              </button>
            )}
          </div>

          {checklist.length > 0 ? (
            <div className="checklist-list" role="group" aria-label={`${current.chore.title} steps`}>
              {checklist.map((step, i) => {
                const checked = Boolean(steps[i]);
                return (
                  <button
                    key={`${current.claimId}-${i}`}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    className={`checklist-item ${checked ? 'checked' : ''}`}
                    style={isJunior ? { minHeight: 54, fontSize: '1rem' } : undefined}
                    onClick={() => toggleStep(i)}
                  >
                    <span className="checklist-box" aria-hidden="true">
                      {checked && <Check size={14} strokeWidth={3} />}
                    </span>
                    <span className="checklist-label">{step}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            current.chore.description && (
              <div className="hint-box">{current.chore.description}</div>
            )
          )}
        </div>

        <div className="modal-footer">
          {items.length > 1 && index < items.length - 1 && (
            <button type="button" className="btn" onClick={() => setIndex((i) => i + 1)}>
              Skip
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1, minHeight: isJunior ? 52 : 44 }}
            disabled={!ready || busy}
            onClick={handleFinishStep}
          >
            <Check size={16} />{' '}
            {busy
              ? 'Saving...'
              : !ready
                ? `${remaining} ${remaining === 1 ? 'step' : 'steps'} left`
                : index + 1 < items.length
                  ? 'Done — Next!'
                  : 'Finish Routine!'}
          </button>
        </div>
      </div>
    </div>
  );
}
