import type {
  Chore,
  ChoreClaim,
  DeadlineEvaluation,
  RoomData
} from '../types/dadbucks';

export interface ZonedParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0=Sun..6=Sat
  hour: number; // 0..23
  minute: number;
  second: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
};

export function getZonedParts(nowMs: number, timeZone: string): ZonedParts {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  const parts = dtf.formatToParts(new Date(nowMs));
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const rawHour = parseInt(map.hour ?? '0', 10);
  return {
    year: parseInt(map.year ?? '1970', 10),
    month: parseInt(map.month ?? '1', 10),
    day: parseInt(map.day ?? '1', 10),
    weekday: WEEKDAY_MAP[map.weekday ?? 'Sun'] ?? 0,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: parseInt(map.minute ?? '0', 10),
    second: parseInt(map.second ?? '0', 10)
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getRoomDateKey(nowMs: number, timeZone: string): string {
  const p = getZonedParts(nowMs, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function getDayOfWeek(nowMs: number, timeZone: string): number {
  return getZonedParts(nowMs, timeZone).weekday;
}

/**
 * ISO-8601 week key (YYYY-Www) calculated from the room's local calendar date.
 */
export function getRoomWeekKey(nowMs: number, timeZone: string): string {
  const p = getZonedParts(nowMs, timeZone);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad2(weekNo)}`;
}

/**
 * Converts a local calendar date (YYYY-MM-DD) and wall-clock time (HH:mm)
 * in the specified IANA time zone into an accurate UTC timestamp (ms),
 * respecting DST offsets.
 */
export function zonedDateTimeToUtcMs(
  dateKey: string,
  timeHHMM: string,
  timeZone: string
): number | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  const tm = /^(\d{2}):(\d{2})$/.exec(timeHHMM || '23:59');
  if (!dm || !tm) return null;

  const year = parseInt(dm[1], 10);
  const month = parseInt(dm[2], 10);
  const day = parseInt(dm[3], 10);
  const hour = parseInt(tm[1], 10);
  const minute = parseInt(tm[2], 10);

  const desiredUtcWall = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  // Two-pass offset resolution handles DST transitions reliably.
  let guess = desiredUtcWall;
  for (let i = 0; i < 2; i++) {
    const zp = getZonedParts(guess, timeZone);
    const actualUtcWall = Date.UTC(zp.year, zp.month - 1, zp.day, zp.hour, zp.minute, 0, 0);
    const offsetMs = actualUtcWall - guess;
    guess = desiredUtcWall - offsetMs;
  }
  return guess;
}

/**
 * Computes the Sunday date key at the end of the current ISO week (Mon-Sun).
 */
export function getEndOfWeekDateKey(nowMs: number, timeZone: string): string {
  const p = getZonedParts(nowMs, timeZone);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const isoDay = d.getUTCDay() || 7; // Mon=1 .. Sun=7
  d.setUTCDate(d.getUTCDate() + (7 - isoDay));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function diffDateKeysInDays(fromDateKey: string, toDateKey: string): number {
  const parse = (k: string) => {
    const [y, m, d] = k.split('-').map((n) => parseInt(n, 10));
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  return Math.round((parse(toDateKey) - parse(fromDateKey)) / 86_400_000);
}

export function getChorePeriodKey(chore: Chore, nowMs: number, timeZone: string): string {
  switch (chore.scheduleType) {
    case 'once':
      return 'once';
    case 'weekly':
      return getRoomWeekKey(nowMs, timeZone);
    case 'daily':
    case 'custom_days':
    default:
      return getRoomDateKey(nowMs, timeZone);
  }
}

export function isChoreScheduledForNow(chore: Chore, nowMs: number, timeZone: string): boolean {
  if (chore.archived) return false;
  if (chore.scheduleType === 'custom_days') {
    const days = chore.daysOfWeek ?? [];
    if (days.length === 0) return false;
    return days.includes(getDayOfWeek(nowMs, timeZone));
  }
  return true;
}

export function isChoreAssignedToKid(chore: Chore, kidId: string): boolean {
  if (chore.assignmentType === 'everyone') return true;
  if (chore.assignmentType === 'specific') return chore.assignedKidIds.includes(kidId);
  return false;
}

/**
 * Deterministic claim ID:
 * - Bounties omit kidId so only ONE kid can claim/complete a bounty per period.
 * - Specific / Everyone chores include kidId so each kid gets their own copy.
 */
export function getChoreClaimId(chore: Chore, periodKey: string, kidId: string): string {
  if (chore.assignmentType === 'bounty') {
    return `${chore.id}__${periodKey}`;
  }
  return `${chore.id}__${periodKey}__${kidId}`;
}

export function formatCountdown(diffMs: number): string {
  const absMs = Math.abs(diffMs);
  const totalMin = Math.floor(absMs / 60_000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;

  let body = '';
  if (days > 0) body = `${days}d ${hours}h`;
  else if (hours > 0) body = `${hours}h ${mins}m`;
  else body = `${Math.max(1, mins)}m`;

  return diffMs >= 0 ? `Due in ${body}` : `Overdue by ${body}`;
}

export function evaluateDeadline(
  chore: Chore,
  nowMs: number,
  timeZone: string
): DeadlineEvaluation {
  const rawBase = Number(chore.valueDb);
  const baseValue = Number.isFinite(rawBase) ? Math.max(0, Math.round(rawBase)) : 1;
  const onTimeBonus = Math.max(0, Math.round(chore.onTimeBonusDb || 0));
  const latePenalty = Math.max(0, Math.round(chore.latePenaltyDb || 0));

  if (chore.deadlineMode === 'none') {
    return {
      hasDeadline: false,
      dueAtMs: null,
      status: 'none',
      countdownLabel: '',
      effectiveValueDb: baseValue,
      bonusAppliedDb: 0,
      penaltyAppliedDb: 0
    };
  }

  let dueDateKey: string;
  if (chore.scheduleType === 'once') {
    if (!chore.dueDate) {
      return {
        hasDeadline: false,
        dueAtMs: null,
        status: 'none',
        countdownLabel: '',
        effectiveValueDb: baseValue,
        bonusAppliedDb: 0,
        penaltyAppliedDb: 0
      };
    }
    dueDateKey = chore.dueDate;
  } else if (chore.scheduleType === 'weekly') {
    dueDateKey = getEndOfWeekDateKey(nowMs, timeZone);
  } else {
    dueDateKey = getRoomDateKey(nowMs, timeZone);
  }

  const dueAtMs = zonedDateTimeToUtcMs(dueDateKey, chore.dueTime || '23:59', timeZone);
  if (dueAtMs === null) {
    return {
      hasDeadline: false,
      dueAtMs: null,
      status: 'none',
      countdownLabel: '',
      effectiveValueDb: baseValue,
      bonusAppliedDb: 0,
      penaltyAppliedDb: 0
    };
  }

  const diffMs = dueAtMs - nowMs;
  const twoHoursMs = 2 * 60 * 60 * 1000;

  if (diffMs < 0) {
    if (chore.deadlineMode === 'hard') {
      return {
        hasDeadline: true,
        dueAtMs,
        status: 'expired',
        countdownLabel: 'Expired',
        effectiveValueDb: 0,
        bonusAppliedDb: 0,
        penaltyAppliedDb: 0
      };
    }
    const clampedValue = Math.max(0, baseValue - latePenalty);
    return {
      hasDeadline: true,
      dueAtMs,
      status: 'overdue',
      countdownLabel: formatCountdown(diffMs),
      effectiveValueDb: clampedValue,
      bonusAppliedDb: 0,
      penaltyAppliedDb: baseValue - clampedValue
    };
  }

  return {
    hasDeadline: true,
    dueAtMs,
    status: diffMs <= twoHoursMs ? 'due_soon' : 'upcoming',
    countdownLabel: formatCountdown(diffMs),
    effectiveValueDb: baseValue + onTimeBonus,
    bonusAppliedDb: onTimeBonus,
    penaltyAppliedDb: 0
  };
}

export interface ChoreWithState {
  chore: Chore;
  periodKey: string;
  claimId: string;
  claim?: ChoreClaim;
  deadline: DeadlineEvaluation;
  claimedByOtherKidName?: string;
}

export interface KidChoresBuckets {
  myChores: ChoreWithState[];
  bounties: ChoreWithState[];
  pendingApproval: ChoreWithState[];
  completed: ChoreWithState[];
  expired: ChoreWithState[];
}

export function getChoresForKid(
  data: RoomData,
  kidId: string,
  nowMs: number,
  timeZone: string
): KidChoresBuckets {
  const buckets: KidChoresBuckets = {
    myChores: [],
    bounties: [],
    pendingApproval: [],
    completed: [],
    expired: []
  };

  const chores = Object.values(data.chores).sort((a, b) => b.createdAt - a.createdAt);

  const hiddenMysteryChoreId =
    data.mysteryBounty && !data.mysteryBounty.revealedAt ? data.mysteryBounty.choreId : null;

  for (const chore of chores) {
    if (hiddenMysteryChoreId && chore.id === hiddenMysteryChoreId) continue;
    if (!isChoreScheduledForNow(chore, nowMs, timeZone)) continue;

    const isBounty = chore.assignmentType === 'bounty';
    if (!isBounty && !isChoreAssignedToKid(chore, kidId)) continue;

    const periodKey = getChorePeriodKey(chore, nowMs, timeZone);
    const claimId = getChoreClaimId(chore, periodKey, kidId);
    const claim = data.choreClaims[claimId];
    const deadline = evaluateDeadline(chore, nowMs, timeZone);

    const item: ChoreWithState = { chore, periodKey, claimId, claim, deadline };

    if (isBounty && claim && claim.kidId !== kidId) {
      if (claim.status === 'rejected') {
        // Rejected bounty becomes available again to claim.
        item.claim = undefined;
      } else {
        item.claimedByOtherKidName = data.kids[claim.kidId]?.name ?? 'Sibling';
        buckets.bounties.push(item);
        continue;
      }
    }

    if (item.claim?.status === 'approved') {
      buckets.completed.push(item);
      continue;
    }

    if (item.claim?.status === 'pending_approval') {
      buckets.pendingApproval.push(item);
      continue;
    }

    if (deadline.status === 'expired' && !item.claim) {
      buckets.expired.push(item);
      continue;
    }

    if (isBounty) {
      buckets.bounties.push(item);
    } else {
      buckets.myChores.push(item);
    }
  }

  return buckets;
}
