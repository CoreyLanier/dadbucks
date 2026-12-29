import { useMemo } from 'react';
import { Activity, AlertTriangle, ArrowDownRight, CheckCircle2, GraduationCap, ShieldAlert, Zap } from 'lucide-react';
import {
  HABIT_WEEKLY_CAP,
  VELOCITY_CEILING,
  VELOCITY_TARGET_MAX,
  VELOCITY_TARGET_MIN,
  WEEKLY_BONUS_WARN_DB,
  computeEconomyHealth,
  computeHabitGraduationSuggestions
} from '../../engine/economy';
import { formatDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';

interface EconomyHealthPanelProps {
  data: RoomData;
  adapter: RoomDataAdapter;
}

export function EconomyHealthPanel({ data, adapter }: EconomyHealthPanelProps) {
  const { showToast } = useToast();
  const health = useMemo(() => computeEconomyHealth(data), [data]);
  const grad = useMemo(() => computeHabitGraduationSuggestions(data), [data]);

  const handleEnableAutoApprove = async (choreId: string, choreTitle: string) => {
    const chore = data.chores[choreId];
    if (!chore) return;
    try {
      await adapter.upsertChore({ ...chore, autoApprove: true });
      showToast(`Enabled Auto-Approve for "${choreTitle}"!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update chore', 'error');
    }
  };

  const handleStepDownHabit = async (choreId: string, choreTitle: string, nextValueDb: number) => {
    const chore = data.chores[choreId];
    if (!chore) return;
    try {
      await adapter.upsertChore({ ...chore, valueDb: nextValueDb });
      showToast(
        nextValueDb === 0
          ? `Graduated "${choreTitle}" to 0 DB Family Baseline!`
          : `Stepped down "${choreTitle}" to ${nextValueDb} DB.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to graduate habit', 'error');
    }
  };

  const statusPill =
    health.overallStatus === 'healthy'
      ? { cls: 'pill-emerald', label: 'Healthy & Balanced' }
      : health.overallStatus === 'watch'
        ? { cls: 'pill-gold', label: `Watch (${health.warnings.length})` }
        : { cls: 'pill-danger', label: `Inflation Alert (${health.warnings.length})` };

  return (
    <section className="economy-panel" aria-label="Central Bank Economy Health">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="section-icon" aria-hidden="true">
            <Activity size={16} />
          </span>
          <div>
            <div className="font-bold text-sm">Central Bank Economy Health</div>
            <div className="text-xs text-muted">
              Target {VELOCITY_TARGET_MIN}–{VELOCITY_TARGET_MAX} DB/wk · Ceiling {VELOCITY_CEILING} DB/wk · Habits ≤ {HABIT_WEEKLY_CAP} DB/wk
            </div>
          </div>
        </div>
        <span className={`pill ${statusPill.cls}`}>{statusPill.label}</span>
      </div>

      {/* Per-kid weekly velocity meters */}
      <div className="economy-kid-grid">
        {health.kids.map((k) => {
          const pct = Math.min(100, Math.round((k.routineBaseWeeklyDb / 100) * 100));
          const maxIou = data.settings.maxIouDebtDb ?? 25;
          return (
            <div key={k.kidId} className="economy-kid-card">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-sm">
                  {k.avatar} {k.name}
                </div>
                <span
                  className={`pill db-mono ${
                    k.status === 'warning'
                      ? 'pill-danger'
                      : k.status === 'high'
                        ? 'pill-gold'
                        : k.status === 'low'
                          ? 'pill-blue'
                          : 'pill-emerald'
                  }`}
                >
                  {k.routineBaseWeeklyDb} DB/wk
                </span>
              </div>

              <div
                className="economy-meter-wrap"
                role="progressbar"
                aria-valuenow={k.routineBaseWeeklyDb}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${k.name} weekly earning velocity ${k.routineBaseWeeklyDb} DB per week`}
                title={`Target 50–70 DB/wk shaded band. Max with bonuses: ${k.routineMaxWeeklyDb} DB/wk`}
              >
                <div className="economy-meter-target-band" />
                <div
                  className={`economy-meter-fill ${k.status}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="text-xs text-muted">
                Habits: <strong>{k.habitWeeklyDb} DB</strong> · Chores:{' '}
                <strong>{k.coreChoreWeeklyDb} DB</strong>
                {k.routineMaxWeeklyDb > k.routineBaseWeeklyDb && (
                  <> · Max w/ bonus: {k.routineMaxWeeklyDb}</>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                <span className="pill pill-muted db-mono">
                  Earned wk: {formatDb(k.actualWeeklyEarnedDb)}
                </span>
                <span
                  className={`pill db-mono ${
                    k.weeklyAdHocBonusDb > WEEKLY_BONUS_WARN_DB ? 'pill-gold' : 'pill-muted'
                  }`}
                >
                  Bonuses: {k.weeklyAdHocBonusDb}/{WEEKLY_BONUS_WARN_DB}
                </span>
                {k.outstandingIouDb > 0 && (
                  <span className="pill pill-danger db-mono">
                    IOU: {k.outstandingIouDb}/{maxIou}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Central Bank Warnings */}
      {health.warnings.length > 0 ? (
        <div className="mt-3">
          <div className="font-bold text-xs text-muted mb-1 flex items-center gap-1">
            <ShieldAlert size={13} aria-hidden="true" /> Central Bank Warnings
          </div>
          {health.warnings.map((w) => (
            <div
              key={w.id}
              className={`economy-warning-item ${w.severity === 'critical' ? 'critical' : ''}`}
            >
              <AlertTriangle
                size={16}
                color={w.severity === 'critical' ? 'var(--danger)' : 'var(--gold)'}
                aria-hidden="true"
                style={{ flexShrink: 0, marginTop: 2 }}
              />
              <div>
                <div className="font-bold text-xs">{w.title}</div>
                <div className="text-xs text-muted">{w.detail}</div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-xs text-muted mt-3 flex items-center gap-2">
          <CheckCircle2 size={14} color="var(--emerald)" aria-hidden="true" />
          No inflation warnings — velocity, habit share, and reward tiers follow the Economy Constitution.
        </div>
      )}

      {/* Guided Habit Graduation Assistant (ECON-03) */}
      {(grad.suggestions.length > 0 || grad.graduatableHabits.length > 0) && (
        <div className="mt-3">
          <div className="font-bold text-xs text-muted mb-1 flex items-center gap-1">
            <GraduationCap size={14} aria-hidden="true" /> Guided Habit Graduation Assistant
          </div>

          {grad.suggestions.length > 0 ? (
            grad.suggestions.map((s) => (
              <div key={`${s.choreId}-${s.action}`} className="graduation-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="font-bold text-sm">
                    {s.choreIcon} {s.choreTitle}{' '}
                    <span className="pill pill-muted db-mono">{s.currentValueDb} DB</span>
                  </div>
                  <div className="text-xs text-muted">{s.reason}</div>
                </div>
                {s.action === 'enable_auto_approve' ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => handleEnableAutoApprove(s.choreId, s.choreTitle)}
                  >
                    <Zap size={13} aria-hidden="true" /> Enable Auto-Approve
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-gold"
                    onClick={() =>
                      handleStepDownHabit(s.choreId, s.choreTitle, s.nextValueDb ?? 0)
                    }
                  >
                    <ArrowDownRight size={13} aria-hidden="true" /> Graduate ({s.currentValueDb} →{' '}
                    {s.nextValueDb} DB)
                  </button>
                )}
              </div>
            ))
          ) : (
            <div className="text-xs text-muted mb-2">
              No automatic graduation nudges yet — you can manually graduate any daily habit below:
            </div>
          )}

          {grad.suggestions.length === 0 &&
            grad.graduatableHabits.slice(0, 3).map((h) => (
              <div key={h.choreId} className="graduation-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="font-bold text-xs">
                    {h.choreIcon} {h.choreTitle}{' '}
                    <span className="pill pill-muted db-mono">{h.currentValueDb} DB</span>
                    {h.autoApprove && <span className="pill pill-purple ml-1">Auto</span>}
                  </div>
                  <div className="text-xs text-muted">
                    {h.completedLast30d} done in last 30d ({h.totalApproved} total)
                  </div>
                </div>
                <div className="flex gap-2">
                  {!h.autoApprove && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleEnableAutoApprove(h.choreId, h.choreTitle)}
                    >
                      Auto-Approve
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleStepDownHabit(h.choreId, h.choreTitle, h.nextValueDb)}
                  >
                    {h.currentValueDb} → {h.nextValueDb} DB
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
