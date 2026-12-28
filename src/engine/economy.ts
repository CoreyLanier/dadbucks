import type { Chore, CustomGoal, RoomData } from '../types/dadbucks';
import { computeKidBalances } from './balances';
import { getRoomWeekKey, isChoreAssignedToKid } from './chores';

export const VELOCITY_TARGET_MIN = 50;
export const VELOCITY_TARGET_MAX = 70;
export const VELOCITY_CEILING = 85;
export const HABIT_WEEKLY_CAP = 30;
export const WEEKLY_BONUS_WARN_DB = 12;
export const MAX_PARENT_MATCH_PCT = 50;

export type NamedGoalTier = 'small' | 'medium' | 'large';

export interface NamedGoalPricing {
  retailPriceUsd: number;
  tier: NamedGoalTier;
  rateDbPerUsd: 10 | 12 | 20;
  targetDb: number;
  rawCashDb: number;
  savingsVsCashDb: number;
  estimatedWeeks: number;
  warning?: string;
}

/**
 * Guided Central Bank pricer for Named Big Goals (`docs/ECONOMY_ANCHOR_PROMPT.md`).
 * - $50+  → 10 DB/$1 (Large Named Goal — 50% better than raw cash)
 * - $20–$49 → 12 DB/$1 (Medium Named Goal — 40% better than raw cash)
 * - < $20 → 20 DB/$1 (Raw cash floor with Central Bank warning)
 */
export function priceNamedBigGoal(
  retailPriceUsd: number,
  weeklyVelocityDb = 60
): NamedGoalPricing {
  const cleanUsd = Math.max(1, Math.round(retailPriceUsd * 100) / 100);
  const velocity = Math.max(1, weeklyVelocityDb);
  const rawCashDb = Math.max(1, Math.round(cleanUsd * 20));

  let tier: NamedGoalTier;
  let rateDbPerUsd: 10 | 12 | 20;
  let warning: string | undefined;

  if (cleanUsd >= 50) {
    tier = 'large';
    rateDbPerUsd = 10;
  } else if (cleanUsd >= 20) {
    tier = 'medium';
    rateDbPerUsd = 12;
  } else {
    tier = 'small';
    rateDbPerUsd = 20;
    warning =
      'Items under $20 use the 20 DB/$1 raw cash rate. Pick a $20+ Named Big Goal or ask a parent to add a Tier 1/2 store reward instead.';
  }

  const targetDb = Math.max(1, Math.round(cleanUsd * rateDbPerUsd));
  const savingsVsCashDb = Math.max(0, rawCashDb - targetDb);
  const estimatedWeeks = Math.max(1, Math.round((targetDb / velocity) * 10) / 10);

  return {
    retailPriceUsd: cleanUsd,
    tier,
    rateDbPerUsd,
    targetDb,
    rawCashDb,
    savingsVsCashDb,
    estimatedWeeks,
    warning
  };
}

export interface GoalMatchBreakdown {
  targetDb: number;
  parentMatchPct: number;
  matchDb: number;
  kidShareDb: number;
  hasActiveMatch: boolean;
}

/**
 * Computes the Goal-Locked Parent Savings Match breakdown (`GAME-02`).
 * Match only activates after parent approval and is capped at 0..50%.
 */
export function computeGoalMatchBreakdown(goal: CustomGoal): GoalMatchBreakdown {
  const targetDb = Math.max(1, Math.round(goal.targetDb || 1));
  const clampedPct = Math.min(
    MAX_PARENT_MATCH_PCT,
    Math.max(0, Math.round(Number(goal.parentMatchPct) || 0))
  );
  const hasActiveMatch = Boolean(goal.parentApproved) && clampedPct > 0;
  const matchDb = hasActiveMatch ? Math.round(targetDb * (clampedPct / 100)) : 0;
  const kidShareDb = Math.max(1, targetDb - matchDb);

  return {
    targetDb,
    parentMatchPct: clampedPct,
    matchDb,
    kidShareDb,
    hasActiveMatch
  };
}

export function computeChoreWeeklyOccurrences(chore: Chore): number {
  switch (chore.scheduleType) {
    case 'daily':
      return 7;
    case 'custom_days':
      return chore.daysOfWeek?.length ?? 0;
    case 'weekly':
      return 1;
    case 'once':
    default:
      return 0;
  }
}

export function computeChoreWeeklyDb(chore: Chore): number {
  if (chore.archived) return 0;
  const val = Math.max(0, Math.round(Number(chore.valueDb) || 0));
  return computeChoreWeeklyOccurrences(chore) * val;
}

export type KidVelocityStatus = 'low' | 'healthy' | 'high' | 'warning';

export interface KidEconomyHealth {
  kidId: string;
  name: string;
  avatar: string;
  habitWeeklyDb: number;
  coreChoreWeeklyDb: number;
  routineBaseWeeklyDb: number;
  routineMaxWeeklyDb: number;
  actualWeeklyEarnedDb: number;
  weeklyAdHocBonusDb: number;
  outstandingIouDb: number;
  status: KidVelocityStatus;
}

export interface EconomyWarning {
  id: string;
  severity: 'warn' | 'critical';
  area: 'velocity' | 'habits' | 'bonuses' | 'rewards' | 'chores';
  title: string;
  detail: string;
}

export interface EconomyHealthReport {
  overallStatus: 'healthy' | 'watch' | 'warning';
  kids: KidEconomyHealth[];
  warnings: EconomyWarning[];
}

function isRoutineHabit(chore: Chore): boolean {
  const occurrences = computeChoreWeeklyOccurrences(chore);
  return chore.valueDb <= 2 && occurrences >= 5;
}

/**
 * Live Economy Velocity & Inflation Health Monitor (`ECON-02`).
 * Audits routine weekly income, habit share, ad-hoc bonuses, reward hierarchy,
 * and deadline bonus ratios against `docs/ECONOMY_ANCHOR_PROMPT.md`.
 */
export function computeEconomyHealth(
  data: RoomData,
  nowMs = Date.now()
): EconomyHealthReport {
  const tz = data.settings.timeZone || 'America/Chicago';
  const currentWeekKey = getRoomWeekKey(nowMs, tz);
  const warnings: EconomyWarning[] = [];
  const activeChores = Object.values(data.chores).filter((c) => !c.archived);

  const kids: KidEconomyHealth[] = data.kidOrder
    .map((id) => data.kids[id])
    .filter((k): k is NonNullable<typeof k> => Boolean(k))
    .map((kid) => {
      let habitWeeklyDb = 0;
      let coreChoreWeeklyDb = 0;
      let routineBonusWeeklyDb = 0;

      for (const chore of activeChores) {
        if (chore.assignmentType === 'bounty') continue;
        if (!isChoreAssignedToKid(chore, kid.id)) continue;
        const occurrences = computeChoreWeeklyOccurrences(chore);
        if (occurrences === 0) continue;

        const baseWeekly = occurrences * Math.max(0, Math.round(chore.valueDb || 0));
        const bonusWeekly =
          chore.deadlineMode !== 'none'
            ? occurrences * Math.max(0, Math.round(chore.onTimeBonusDb || 0))
            : 0;

        if (isRoutineHabit(chore)) {
          habitWeeklyDb += baseWeekly;
        } else {
          coreChoreWeeklyDb += baseWeekly;
        }
        routineBonusWeeklyDb += bonusWeekly;
      }

      const routineBaseWeeklyDb = habitWeeklyDb + coreChoreWeeklyDb;
      const routineMaxWeeklyDb = routineBaseWeeklyDb + routineBonusWeeklyDb;
      const balances = computeKidBalances(data, kid.id, nowMs, tz);

      let weeklyAdHocBonusDb = 0;
      for (const entry of Object.values(data.ledger)) {
        if (entry.kidId !== kid.id) continue;
        if (entry.type !== 'bonus' && entry.type !== 'gift') continue;
        if (getRoomWeekKey(entry.createdAt, tz) !== currentWeekKey) continue;
        weeklyAdHocBonusDb += Math.max(0, Math.round(Number(entry.amountDb) || 0));
      }

      let status: KidVelocityStatus = 'healthy';
      if (routineBaseWeeklyDb > VELOCITY_CEILING) {
        status = 'warning';
      } else if (routineBaseWeeklyDb > VELOCITY_TARGET_MAX) {
        status = 'high';
      } else if (routineBaseWeeklyDb < VELOCITY_TARGET_MIN && activeChores.length > 0) {
        status = 'low';
      }

      if (routineBaseWeeklyDb > VELOCITY_CEILING) {
        warnings.push({
          id: `vel_${kid.id}`,
          severity: 'critical',
          area: 'velocity',
          title: `${kid.name}: routine income exceeds ${VELOCITY_CEILING} DB/wk`,
          detail: `${routineBaseWeeklyDb} DB/wk base (${routineMaxWeeklyDb} DB max). Consider graduating older habits down to keep target 50–70 DB/wk.`
        });
      }

      if (habitWeeklyDb > HABIT_WEEKLY_CAP) {
        warnings.push({
          id: `hab_${kid.id}`,
          severity: 'warn',
          area: 'habits',
          title: `${kid.name}: daily habits exceed ${HABIT_WEEKLY_CAP} DB/wk`,
          detail: `${habitWeeklyDb} DB/wk from habits alone. Graduate mastered habits (2 → 1 → 0 DB) so real chores stay central.`
        });
      }

      if (weeklyAdHocBonusDb > WEEKLY_BONUS_WARN_DB) {
        warnings.push({
          id: `bon_${kid.id}`,
          severity: 'warn',
          area: 'bonuses',
          title: `${kid.name}: ${weeklyAdHocBonusDb} DB ad-hoc bonuses this week`,
          detail: `Keep spontaneous bonuses/gifts near ≤${WEEKLY_BONUS_WARN_DB} DB/wk (~10–15% of velocity) to avoid inflation.`
        });
      }

      return {
        kidId: kid.id,
        name: kid.name,
        avatar: kid.avatar,
        habitWeeklyDb,
        coreChoreWeeklyDb,
        routineBaseWeeklyDb,
        routineMaxWeeklyDb,
        actualWeeklyEarnedDb: balances.weeklyEarnedDb,
        weeklyAdHocBonusDb,
        outstandingIouDb: balances.outstandingIouDb,
        status
      };
    });

  // Reward hierarchy checks
  for (const reward of Object.values(data.rewards)) {
    if (!reward.active) continue;
    if (reward.category === 'screen_time') {
      if (reward.featured) {
        warnings.push({
          id: `rew_feat_${reward.id}`,
          severity: 'warn',
          area: 'rewards',
          title: `Solo screen time featured: "${reward.title}"`,
          detail: 'Unfeature solo screen time so Tier 1 family activities stay front and center.'
        });
      }
      if (!reward.cooldownDays || reward.cooldownDays <= 0) {
        warnings.push({
          id: `rew_cd_${reward.id}`,
          severity: 'warn',
          area: 'rewards',
          title: `Missing cooldown on "${reward.title}"`,
          detail: 'Add cooldownDays (e.g., 2–3 days) on solo screen time to prevent reward farming.'
        });
      }
    } else if (reward.category === 'cash_out' && reward.featured) {
      warnings.push({
        id: `rew_cash_${reward.id}`,
        severity: 'critical',
        area: 'rewards',
        title: `Raw Cash Out featured: "${reward.title}"`,
        detail: 'Never feature raw Cash Out. Keep it unfeatured at the bottom (20 DB/$1 floor).'
      });
    }
  }

  // Chore bonus ratio checks
  for (const chore of activeChores) {
    if (chore.deadlineMode === 'none') continue;
    const val = Math.max(0, Math.round(chore.valueDb || 0));
    const bonus = Math.max(0, Math.round(chore.onTimeBonusDb || 0));
    if (val > 0 && bonus > Math.floor(val * 0.34)) {
      warnings.push({
        id: `ch_bon_${chore.id}`,
        severity: 'warn',
        area: 'chores',
        title: `High on-time bonus on "${chore.title}"`,
        detail: `+${bonus} DB on a ${val} DB chore exceeds ~33% cap. Keep bonuses to +1 DB (or +2 DB on 8+ DB chores).`
      });
    }
  }

  const hasCritical = warnings.some((w) => w.severity === 'critical');
  const overallStatus = hasCritical ? 'warning' : warnings.length > 0 ? 'watch' : 'healthy';

  return { overallStatus, kids, warnings };
}

export interface HabitGraduationSuggestion {
  choreId: string;
  choreTitle: string;
  choreIcon: string;
  currentValueDb: number;
  autoApprove: boolean;
  completedLast30d: number;
  totalApproved: number;
  action: 'enable_auto_approve' | 'step_down_db';
  nextValueDb?: number;
  reason: string;
}

export interface GraduatableHabitItem {
  choreId: string;
  choreTitle: string;
  choreIcon: string;
  currentValueDb: number;
  nextValueDb: number;
  autoApprove: boolean;
  completedLast30d: number;
  totalApproved: number;
}

export interface HabitGraduationReport {
  suggestions: HabitGraduationSuggestion[];
  graduatableHabits: GraduatableHabitItem[];
}

/**
 * Guided Habit Graduation Assistant (`ECON-03`).
 * Flags mastered daily/weekday habits (<= 2 DB) ready for auto-approve
 * or step-down (2 → 1 → 0 DB unpaid family baseline).
 */
export function computeHabitGraduationSuggestions(
  data: RoomData,
  nowMs = Date.now()
): HabitGraduationReport {
  const health = computeEconomyHealth(data, nowMs);
  const thirtyDaysAgo = nowMs - 30 * 86_400_000;
  const highVelocityKidIds = new Set(
    health.kids.filter((k) => k.routineBaseWeeklyDb > VELOCITY_TARGET_MAX).map((k) => k.kidId)
  );

  const suggestions: HabitGraduationSuggestion[] = [];
  const graduatableHabits: GraduatableHabitItem[] = [];

  for (const chore of Object.values(data.chores)) {
    if (chore.archived) continue;
    const val = Math.max(0, Math.round(chore.valueDb || 0));
    const occurrences = computeChoreWeeklyOccurrences(chore);
    if (val <= 0 || val > 2 || occurrences < 5) continue;

    let completedLast30d = 0;
    let totalApproved = 0;
    for (const claim of Object.values(data.choreClaims)) {
      if (claim.choreId !== chore.id || claim.status !== 'approved') continue;
      totalApproved += 1;
      const ts = claim.submittedAt ?? claim.resolvedAt ?? claim.claimedAt ?? 0;
      if (ts >= thirtyDaysAgo) completedLast30d += 1;
    }

    const nextValueDb = Math.max(0, val - 1);
    graduatableHabits.push({
      choreId: chore.id,
      choreTitle: chore.title,
      choreIcon: chore.icon,
      currentValueDb: val,
      nextValueDb,
      autoApprove: Boolean(chore.autoApprove),
      completedLast30d,
      totalApproved
    });

    const assignedHighVel =
      chore.assignmentType === 'everyone'
        ? highVelocityKidIds.size > 0
        : chore.assignedKidIds.some((id) => highVelocityKidIds.has(id));

    if (!chore.autoApprove && (completedLast30d >= 5 || totalApproved >= 10)) {
      suggestions.push({
        choreId: chore.id,
        choreTitle: chore.title,
        choreIcon: chore.icon,
        currentValueDb: val,
        autoApprove: false,
        completedLast30d,
        totalApproved,
        action: 'enable_auto_approve',
        reason: `${completedLast30d} completions in 30d (${totalApproved} total). Ready to trust with Auto-Approve.`
      });
    } else if (chore.autoApprove && (completedLast30d >= 10 || assignedHighVel)) {
      suggestions.push({
        choreId: chore.id,
        choreTitle: chore.title,
        choreIcon: chore.icon,
        currentValueDb: val,
        autoApprove: true,
        completedLast30d,
        totalApproved,
        action: 'step_down_db',
        nextValueDb,
        reason: assignedHighVel
          ? `A kid is above 70 DB/wk target — graduate from ${val} DB to ${nextValueDb} DB.`
          : `${completedLast30d} completions in 30d while auto-approved — ready to step down to ${nextValueDb} DB.`
      });
    }
  }

  return { suggestions, graduatableHabits };
}
