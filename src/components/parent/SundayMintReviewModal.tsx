import { useMemo, useState } from 'react';
import { Award, CheckCircle2, ChevronLeft, ChevronRight, Sparkles, Target, X } from 'lucide-react';
import { FAMILY_QUEST_PRESETS } from '../../data/starterTemplates';
import { computeSundayMintReview } from '../../engine/rituals';
import { formatDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';
import { useEscapeKey } from '../../utils/useEscapeKey';

interface SundayMintReviewModalProps {
  data: RoomData;
  adapter: RoomDataAdapter;
  onClose: () => void;
}

export function SundayMintReviewModal({
  data,
  adapter,
  onClose
}: SundayMintReviewModalProps) {
  const { showToast } = useToast();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [bannerDraft, setBannerDraft] = useState(data.settings.bannerText || '');
  const [busy, setBusy] = useState(false);

  useEscapeKey(onClose);

  const summary = useMemo(() => computeSundayMintReview(data), [data]);

  const handleShoutOut = async (kidId: string, kidName: string) => {
    try {
      await adapter.addManualLedgerEntry({
        kidId,
        type: 'bonus',
        amountDb: 1,
        note: 'Sunday Mint Review Shout-Out!'
      });
      fireConfetti();
      showToast(`Sent +1 DB Sunday Shout-Out to ${kidName}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send shout-out', 'error');
    }
  };

  const handleLaunchQuestPreset = async (idx: number) => {
    const preset = FAMILY_QUEST_PRESETS[idx];
    if (!preset) return;
    try {
      await adapter.setFamilyQuest(preset);
      showToast(`Launched next week's quest: ${preset.title}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not launch quest', 'error');
    }
  };

  const handleFinishReview = async () => {
    setBusy(true);
    try {
      await adapter.updateSettings({
        lastMintReviewWeekKey: summary.weekKey,
        bannerText: bannerDraft.trim()
      });
      fireConfetti();
      showToast('Sunday Family Mint Review complete! Great week!');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not finish review', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Sunday Family Mint Review"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title flex items-center gap-2">
            <Sparkles size={18} color="var(--gold)" aria-hidden="true" /> Sunday Family Mint Review
          </h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="mint-review-steps" role="tablist" aria-label="Review steps">
            {([
              [0, '1. Wins'],
              [1, '2. Goals & Economy'],
              [2, '3. Next Week']
            ] as const).map(([idx, label]) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={step === idx}
                className={`mint-step-pill ${step === idx ? 'active' : ''}`}
                onClick={() => setStep(idx)}
              >
                {label}
              </button>
            ))}
          </div>

          {step === 0 && (
            <div>
              <div className="hint-box mb-3">
                <strong>Week {summary.weekKey}:</strong> Family completed{' '}
                <strong>{summary.totalWeeklyChores} chores</strong> and earned{' '}
                <strong>{formatDb(summary.totalWeeklyEarnedDb)}</strong>!
                {summary.pendingApprovalsCount > 0 && (
                  <> ({summary.pendingApprovalsCount} items still in Approval Inbox.)</>
                )}
              </div>

              {summary.kids.map((k) => (
                <div key={k.kidId} className="list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div className="row-main items-center">
                    <div className={`row-icon avatar-frame-${k.avatarFrame}`}>{k.avatar}</div>
                    <div>
                      <div className="row-title">{k.name}</div>
                      <div className="row-pills">
                        <span className="pill pill-emerald">{k.weeklyChores} chores</span>
                        <span className="pill pill-gold db-mono">+{formatDb(k.weeklyEarnedDb)}</span>
                        <span className="pill pill-blue">🔥 {k.streakCurrent}d</span>
                        {k.newBadgesThisWeek.length > 0 && (
                          <span className="pill pill-purple">
                            <Award size={11} aria-hidden="true" /> {k.newBadgesThisWeek.length} new badge
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-gold"
                    onClick={() => handleShoutOut(k.kidId, k.name)}
                  >
                    +1 DB Shout-Out
                  </button>
                </div>
              ))}
            </div>
          )}

          {step === 1 && (
            <div>
              <div className="card-subtle mb-3">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold text-sm">Central Bank Economy Check</span>
                  <span
                    className={`pill ${
                      summary.economyStatus === 'warning'
                        ? 'pill-danger'
                        : summary.economyStatus === 'watch'
                          ? 'pill-gold'
                          : 'pill-emerald'
                    }`}
                  >
                    {summary.economyStatus === 'healthy'
                      ? 'Balanced ✓'
                      : `${summary.economyWarningsCount} watch item(s)`}
                  </span>
                </div>
                <div className="text-xs text-muted">
                  {summary.graduationSuggestionsCount > 0
                    ? `${summary.graduationSuggestionsCount} habit(s) ready for graduation in the Economy panel.`
                    : 'Habits and weekly earning velocity look steady.'}
                </div>
              </div>

              <div className="font-bold text-xs text-muted mb-2 flex items-center gap-1">
                <Target size={13} aria-hidden="true" /> Savings Goals Progress
              </div>
              {summary.kids.map((k) => (
                <div key={k.kidId} className="card-subtle mb-2">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-sm">
                      {k.avatar} {k.name}
                    </span>
                    <span className="pill pill-emerald db-mono">{formatDb(k.availableDb)}</span>
                  </div>
                  {k.goalTitle ? (
                    <>
                      <div className="text-xs text-muted mb-1">
                        Goal: <strong>{k.goalTitle}</strong> ({k.goalPct}%)
                      </div>
                      <div className="progress-track" style={{ height: 7 }}>
                        <div className="progress-fill gold" style={{ width: `${k.goalPct ?? 0}%` }} />
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-muted">No savings goal pinned yet — pick one together!</div>
                  )}
                </div>
              ))}
            </div>
          )}

          {step === 2 && (
            <div>
              <div className="card-subtle mb-3">
                <div className="font-bold text-sm mb-1">Next Week’s Co-Op Family Quest</div>
                {summary.questProgress && !summary.questProgress.quest.claimedAt ? (
                  <div className="text-xs text-muted">
                    Active: <strong>{summary.questProgress.quest.icon} {summary.questProgress.quest.title}</strong> ({summary.questProgress.currentCount}/{summary.questProgress.targetCount})
                  </div>
                ) : (
                  <>
                    <div className="text-xs text-muted mb-2">Pick a 1-tap Co-Op Quest for the week ahead:</div>
                    <div className="flex flex-wrap gap-2">
                      {FAMILY_QUEST_PRESETS.map((p, idx) => (
                        <button
                          key={p.title}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleLaunchQuestPreset(idx)}
                        >
                          {p.icon} {p.title}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="field">
                <label>Family Banner Message for the Week (optional)</label>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="e.g. Awesome job last week! Let's hit our Pizza Night quest!"
                  value={bannerDraft}
                  onChange={(e) => setBannerDraft(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn"
            disabled={step === 0}
            onClick={() => setStep((s) => (s > 0 ? ((s - 1) as 0 | 1 | 2) : 0))}
          >
            <ChevronLeft size={15} aria-hidden="true" /> Back
          </button>
          {step < 2 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setStep((s) => (s < 2 ? ((s + 1) as 0 | 1 | 2) : 2))}
            >
              Next <ChevronRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={handleFinishReview}
            >
              <CheckCircle2 size={15} aria-hidden="true" /> {busy ? 'Saving...' : 'Finish Mint Review'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
