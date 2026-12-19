import type { BadgeId, KidProfile, RoomData } from '../types/dadbucks';
import { computeKidBalances } from './balances';
import { diffDateKeysInDays } from './chores';

export interface StreakUpdate {
  streakCurrent: number;
  streakBest: number;
  lastChoreDate: string;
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

export interface BadgeEvalExtras {
  wasOnTime?: boolean;
  wasBounty?: boolean;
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

  if (balances.totalChoresCompleted >= 1) grant('first_chore');
  if (balances.totalChoresCompleted >= 10) grant('chore_10');
  if (balances.totalChoresCompleted >= 50) grant('chore_50');

  if (streak >= 3) grant('streak_3');
  if (streak >= 7) grant('streak_7');
  if (streak >= 14) grant('streak_14');

  if (extras.wasOnTime) grant('early_bird');
  if (extras.wasBounty) grant('bounty_hunter');
  if (extras.sentTransfer) grant('generous_sibling');

  if (balances.ledgerDb >= 50) grant('saver_50');
  if (balances.ledgerDb >= 100) grant('saver_100');

  return newlyEarned;
}

export interface LeaderboardRow {
  kidId: string;
  name: string;
  avatar: string;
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
