import type { BadgeId, ChoreClaim, FamilyQuest, KidProfile, RoomData, RoomSettings } from '../types/dadbucks';
import { computeKidBalances } from './balances';
import { diffDateKeysInDays, getRoomDateKey, getRoomWeekKey, shiftDateKey } from './chores';

export const MAX_STREAK_SHIELDS = 2;
export const STREAK_SHIELD_INTERVAL = 7;

export interface StreakUpdate {
  streakCurrent: number;
  streakBest: number;
  lastChoreDate: string;
  streakShields?: number;
  streakShieldDates?: string[];
  streakShieldLastMilestone?: number;
  shieldUsedDates?: string[];
  shieldEarned?: boolean;
}

export function computeUpdatedStreak(kid: KidProfile, roomDateKey: string): StreakUpdate {
  const prevDate = kid.lastChoreDate;
  const prevCurrent = Math.max(0, kid.streakCurrent || 0);
  const prevBest = Math.max(prevCurrent, kid.streakBest || 0);

  if (!prevDate) {
    return {
      streakCurrent: 1,
      streakBest: Math.max(prevBest, 1),
      lastChoreDate: roomDateKey
    };
  }

  const diff = diffDateKeysInDays(prevDate, roomDateKey);
  if (diff <= 0) {
    // Same day (or older backfilled chore): keep current streak unchanged.
    const kept = Math.max(1, prevCurrent);
    return {
      streakCurrent: kept,
      streakBest: Math.max(prevBest, kept),
      lastChoreDate: diff === 0 ? roomDateKey : prevDate
    };
  }

  if (diff === 1) {
    const next = prevCurrent + 1;
    return {
      streakCurrent: next,
      streakBest: Math.max(prevBest, next),
      lastChoreDate: roomDateKey
    };
  }

  // Skipped one or more days: restart streak at 1.
  return {
    streakCurrent: 1,
    streakBest: Math.max(prevBest, 1),
    lastChoreDate: roomDateKey
  };
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Expands the room's saved `streakPauseDates` plus any currently active
 * Family Vacation / Sick Pause range up through `upToDateKey`.
 */
export function getEffectivePausedDates(
  settings: Pick<RoomSettings, 'streakPauseActive' | 'streakPauseStartedDate' | 'streakPauseDates'>,
  upToDateKey: string
): Set<string> {
  const paused = new Set<string>();
  for (const d of settings.streakPauseDates ?? []) {
    if (DATE_KEY_RE.test(d)) paused.add(d);
  }
  if (
    settings.streakPauseActive &&
    settings.streakPauseStartedDate &&
    DATE_KEY_RE.test(settings.streakPauseStartedDate) &&
    DATE_KEY_RE.test(upToDateKey)
  ) {
    const span = diffDateKeysInDays(settings.streakPauseStartedDate, upToDateKey);
    if (span >= 0) {
      const capped = Math.min(span, 120);
      for (let i = 0; i <= capped; i++) {
        paused.add(shiftDateKey(settings.streakPauseStartedDate, i));
      }
    }
  }
  return paused;
}

export interface StreakClaimsOptions {
  pausedDates?: Iterable<string>;
}

/**
 * Computes a kid's chronological streak across all approved chore claims
 * (using submission date so next-morning approvals never break yesterday's streak),
 * bridging Family Pause dates and automatically deploying earned Streak Shields
 * (1 earned per 7 consecutive streak days, max 2 held) when a short unpaused gap occurs.
 */
export function computeKidStreakWithClaims(
  kid: KidProfile,
  claims: Record<string, ChoreClaim>,
  timeZone: string,
  newDateKey?: string,
  options?: StreakClaimsOptions
): StreakUpdate {
  const activeDates = new Set<string>();
  const validNewDate = newDateKey && DATE_KEY_RE.test(newDateKey) ? newDateKey : undefined;

  if (validNewDate) {
    activeDates.add(validNewDate);
  }

  if (kid.lastChoreDate && DATE_KEY_RE.test(kid.lastChoreDate) && (kid.streakCurrent || 0) > 0) {
    const tailLen = Math.min(365, Math.max(1, Math.round(kid.streakCurrent)));
    for (let i = 0; i < tailLen; i++) {
      activeDates.add(shiftDateKey(kid.lastChoreDate, -i));
    }
  }

  for (const c of Object.values(claims)) {
    if (c.kidId !== kid.id || c.status !== 'approved') continue;
    const ts = c.submittedAt ?? c.resolvedAt ?? c.claimedAt;
    if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
      activeDates.add(getRoomDateKey(ts, timeZone));
    }
  }

  let nextShields = Math.min(
    MAX_STREAK_SHIELDS,
    Math.max(0, Math.round(Number(kid.streakShields) || 0))
  );
  const shieldDatesSet = new Set<string>();
  for (const d of kid.streakShieldDates ?? []) {
    if (DATE_KEY_RE.test(d)) shieldDatesSet.add(d);
  }

  if (activeDates.size === 0) {
    return {
      streakCurrent: Math.max(0, kid.streakCurrent || 0),
      streakBest: Math.max(0, kid.streakBest || 0),
      lastChoreDate: kid.lastChoreDate ?? '',
      streakShields: nextShields,
      streakShieldDates: Array.from(shieldDatesSet).sort(),
      streakShieldLastMilestone: Math.max(0, kid.streakShieldLastMilestone || 0)
    };
  }

  const pausedSet = new Set<string>();
  if (options?.pausedDates) {
    for (const d of options.pausedDates) {
      if (DATE_KEY_RE.test(d)) pausedSet.add(d);
    }
  }

  const bridgeDates = new Set<string>([...pausedSet, ...shieldDatesSet]);
  const sorted = Array.from(activeDates).sort();
  const latestDate = sorted[sorted.length - 1];
  const shieldUsedDates: string[] = [];

  // Auto-deploy Streak Shield(s) across the gap immediately preceding validNewDate (if saveable)
  if (validNewDate && nextShields > 0) {
    const prevActive = sorted.filter((d) => d < validNewDate).pop();
    if (prevActive) {
      const gapDays = diffDateKeysInDays(prevActive, validNewDate) - 1;
      if (gapDays > 0 && gapDays <= 120) {
        const unexcused: string[] = [];
        for (let offset = 1; offset <= gapDays; offset++) {
          const day = shiftDateKey(prevActive, offset);
          if (!bridgeDates.has(day)) {
            unexcused.push(day);
          }
        }
        if (unexcused.length > 0 && unexcused.length <= nextShields) {
          for (const d of unexcused) {
            shieldDatesSet.add(d);
            bridgeDates.add(d);
            shieldUsedDates.push(d);
          }
          nextShields -= unexcused.length;
        }
      }
    }
  }

  // Count active chore days in the unbroken chain ending at latestDate (bridging paused/shield dates)
  let streakCurrent = 0;
  let cursor = latestDate;
  for (let steps = 0; steps < 730; steps++) {
    if (activeDates.has(cursor)) {
      streakCurrent += 1;
      cursor = shiftDateKey(cursor, -1);
    } else if (bridgeDates.has(cursor)) {
      cursor = shiftDateKey(cursor, -1);
    } else {
      break;
    }
  }

  // Compute longest active-day run across sorted dates (bridging paused/shield dates)
  let maxRun = 1;
  let currentRun = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const gap = diffDateKeysInDays(prev, curr) - 1;
    let bridged = true;
    if (gap > 0) {
      if (gap > 120) {
        bridged = false;
      } else {
        for (let offset = 1; offset <= gap; offset++) {
          if (!bridgeDates.has(shiftDateKey(prev, offset))) {
            bridged = false;
            break;
          }
        }
      }
    }
    if (bridged) {
      currentRun += 1;
      if (currentRun > maxRun) maxRun = currentRun;
    } else {
      currentRun = 1;
    }
  }

  // Award 1 Streak Shield per 7 consecutive streak days (max 2 held)
  const milestone = Math.floor(streakCurrent / STREAK_SHIELD_INTERVAL) * STREAK_SHIELD_INTERVAL;
  const rawPrevMilestone = Math.max(0, Math.round(Number(kid.streakShieldLastMilestone) || 0));
  const effectivePrevMilestone = streakCurrent < rawPrevMilestone ? 0 : rawPrevMilestone;
  let shieldEarned = false;
  let nextLastMilestone = effectivePrevMilestone;

  if (milestone >= STREAK_SHIELD_INTERVAL && milestone > effectivePrevMilestone) {
    const increments = Math.floor((milestone - effectivePrevMilestone) / STREAK_SHIELD_INTERVAL);
    const before = nextShields;
    nextShields = Math.min(MAX_STREAK_SHIELDS, nextShields + increments);
    shieldEarned = nextShields > before;
    nextLastMilestone = milestone;
  }

  const trimmedShieldDates = Array.from(shieldDatesSet).sort();
  const finalShieldDates =
    trimmedShieldDates.length > 90
      ? trimmedShieldDates.slice(trimmedShieldDates.length - 90)
      : trimmedShieldDates;

  return {
    streakCurrent,
    streakBest: Math.max(kid.streakBest || 0, maxRun, streakCurrent),
    lastChoreDate: latestDate,
    streakShields: nextShields,
    streakShieldDates: finalShieldDates,
    streakShieldLastMilestone: nextLastMilestone,
    shieldUsedDates: shieldUsedDates.length > 0 ? shieldUsedDates : undefined,
    shieldEarned: shieldEarned || undefined
  };
}

export interface BadgeEvalExtras {
  wasOnTime?: boolean;
  wasBounty?: boolean;
  wasChecklistComplete?: boolean;
  wasGraduatedHabit?: boolean;
  shieldEarned?: boolean;
  redeemedFamilyReward?: boolean;
  completedNamedGoal?: boolean;
  completedCoopQuest?: boolean;
  sentTransfer?: boolean;
  streakOverride?: number;
  nowMs?: number;
}

export function evaluateNewBadges(
  data: RoomData,
  kidId: string,
  extras: BadgeEvalExtras = {}
): BadgeId[] {
  const kid = data.kids[kidId];
  if (!kid) return [];

  const unlocked = kid.badges ?? {};
  const newlyEarned: BadgeId[] = [];
  const grant = (id: BadgeId) => {
    if (!unlocked[id] && !newlyEarned.includes(id)) {
      newlyEarned.push(id);
    }
  };

  const balances = computeKidBalances(data, kidId, extras.nowMs, data.settings.timeZone);
  const streak = Math.max(kid.streakCurrent || 0, extras.streakOverride || 0);

  // Chores completed
  if (balances.totalChoresCompleted >= 1) grant('first_chore');
  if (balances.totalChoresCompleted >= 10) grant('chore_10');
  if (balances.totalChoresCompleted >= 25) grant('chore_25');
  if (balances.totalChoresCompleted >= 50) grant('chore_50');
  if (balances.totalChoresCompleted >= 100) grant('chore_100');
  if (balances.weeklyChoresCompleted >= 10) grant('weekly_10');

  // Streaks & shields
  if (streak >= 3) grant('streak_3');
  if (streak >= 7) grant('streak_7');
  if (streak >= 14) grant('streak_14');
  if (streak >= 30) grant('streak_30');
  if (
    extras.shieldEarned ||
    (kid.streakShields ?? 0) > 0 ||
    (kid.streakShieldLastMilestone ?? 0) >= 7
  ) {
    grant('shield_bearer');
  }

  // Habits, checklists, deadlines & bounties
  if (extras.wasOnTime) grant('early_bird');
  if (extras.wasChecklistComplete) grant('checklist_pro');
  if (extras.wasGraduatedHabit) grant('habit_hero');

  let bountyCount = 0;
  for (const claim of Object.values(data.choreClaims)) {
    if (claim.kidId !== kidId || claim.status !== 'approved') continue;
    const ch = data.chores[claim.choreId];
    if (ch?.assignmentType === 'bounty') {
      bountyCount += 1;
    }
  }
  if (extras.wasBounty || bountyCount >= 1) grant('bounty_hunter');
  if (bountyCount >= 5) grant('bounty_5');

  // Savings milestones
  if (balances.ledgerDb >= 50) grant('saver_50');
  if (balances.ledgerDb >= 100) grant('saver_100');
  if (balances.ledgerDb >= 250) grant('saver_250');
  if (balances.ledgerDb >= 500) grant('saver_500');

  // Economy, goals & teamwork
  if (extras.redeemedFamilyReward) grant('family_first');
  if (extras.completedNamedGoal) grant('goal_crusher');
  if (extras.completedCoopQuest) grant('coop_champion');
  if (extras.sentTransfer) grant('generous_sibling');

  return newlyEarned;
}

export interface FamilyQuestProgress {
  quest: FamilyQuest;
  currentCount: number;
  targetCount: number;
  pct: number;
  completed: boolean;
  isCurrentWeek: boolean;
  perKidContributions: Array<{
    kidId: string;
    name: string;
    avatar: string;
    color: string;
    count: number;
  }>;
}

/**
 * Evaluates the Weekly Co-Op Family Quest (`GAME-03`).
 */
export function evaluateFamilyQuestProgress(
  data: RoomData,
  nowMs = Date.now()
): FamilyQuestProgress | null {
  const quest = data.familyQuest;
  if (!quest) return null;

  const tz = data.settings.timeZone || 'America/Chicago';
  const currentWeekKey = getRoomWeekKey(nowMs, tz);
  const isCurrentWeek = quest.weekKey === currentWeekKey;
  const targetCount = Math.max(1, Math.round(quest.targetCount || 1));

  const perKidContributions = data.kidOrder
    .map((id) => data.kids[id])
    .filter((k): k is KidProfile => Boolean(k))
    .map((kid) => {
      const balances = computeKidBalances(data, kid.id, nowMs, tz);
      const count =
        quest.metric === 'db_earned' ? balances.weeklyEarnedDb : balances.weeklyChoresCompleted;
      return {
        kidId: kid.id,
        name: kid.name,
        avatar: kid.avatar,
        avatarFrame: kid.avatarFrame ?? 'none',
        color: kid.color,
        count
      };
    });

  const currentCount = perKidContributions.reduce((sum, k) => sum + k.count, 0);
  const pct = Math.min(100, Math.max(0, Math.round((currentCount / targetCount) * 100)));

  return {
    quest,
    currentCount,
    targetCount,
    pct,
    completed: currentCount >= targetCount,
    isCurrentWeek,
    perKidContributions
  };
}

export interface LeaderboardRow {
  kidId: string;
  name: string;
  avatar: string;
  avatarFrame?: KidProfile['avatarFrame'];
  color: string;
  rank: number;
  weeklyChores: number;
  totalChores: number;
  streakCurrent: number;
  streakBest: number;
  badgeCount: number;
  balanceDb?: number;
}

export function computeLeaderboard(
  data: RoomData,
  nowMs: number,
  timeZone: string,
  includeBalances: boolean
): LeaderboardRow[] {
  const rows: Omit<LeaderboardRow, 'rank'>[] = data.kidOrder
    .map((id) => data.kids[id])
    .filter((k): k is KidProfile => Boolean(k))
    .map((kid) => {
      const b = computeKidBalances(data, kid.id, nowMs, timeZone);
      const row: Omit<LeaderboardRow, 'rank'> = {
        kidId: kid.id,
        name: kid.name,
        avatar: kid.avatar,
        avatarFrame: kid.avatarFrame ?? 'none',
        color: kid.color,
        weeklyChores: b.weeklyChoresCompleted,
        totalChores: b.totalChoresCompleted,
        streakCurrent: kid.streakCurrent || 0,
        streakBest: kid.streakBest || 0,
        badgeCount: Object.keys(kid.badges ?? {}).length
      };
      if (includeBalances) {
        row.balanceDb = b.availableDb;
      }
      return row;
    });

  rows.sort((a, b) => {
    if (b.weeklyChores !== a.weeklyChores) return b.weeklyChores - a.weeklyChores;
    if (b.streakCurrent !== a.streakCurrent) return b.streakCurrent - a.streakCurrent;
    if (b.totalChores !== a.totalChores) return b.totalChores - a.totalChores;
    return a.name.localeCompare(b.name);
  });

  return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
}
