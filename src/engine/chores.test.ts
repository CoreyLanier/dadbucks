import { describe, expect, it } from 'vitest';
import {
  evaluateDeadline,
  getChoreClaimId,
  getChorePeriodKey,
  getChoresForKid,
  getRoomDateKey,
  getRoomWeekKey,
  zonedDateTimeToUtcMs
} from './chores';
import { defaultSettings, normalizeRoomData } from './normalize';
import type { Chore, RoomData } from '../types/dadbucks';

describe('chores engine', () => {
  const tz = 'America/Chicago'; // CDT = UTC-5 in June

  it('computes time-zone-aware date keys and week keys', () => {
    // 2026-06-11 02:00 UTC is still 2026-06-10 21:00 CDT
    const ms = Date.UTC(2026, 5, 11, 2, 0, 0);
    expect(getRoomDateKey(ms, tz)).toBe('2026-06-10');
    expect(getRoomWeekKey(ms, tz)).toBe('2026-W24');
  });

  it('generates deterministic claim IDs for bounties vs per-kid chores', () => {
    const bounty: Chore = {
      id: 'c1', title: 'Dishes', icon: '🍽️', valueDb: 5, assignmentType: 'bounty',
      assignedKidIds: [], scheduleType: 'daily', deadlineMode: 'none', autoApprove: false, archived: false, createdAt: 1
    };
    const everyone: Chore = { ...bounty, id: 'c2', assignmentType: 'everyone' };
    expect(getChoreClaimId(bounty, '2026-06-10', 'maya')).toBe('c1__2026-06-10');
    expect(getChoreClaimId(bounty, '2026-06-10', 'leo')).toBe('c1__2026-06-10');
    expect(getChoreClaimId(everyone, '2026-06-10', 'maya')).toBe('c2__2026-06-10__maya');
    expect(getChoreClaimId(everyone, '2026-06-10', 'leo')).toBe('c2__2026-06-10__leo');
    expect(getChorePeriodKey(bounty, Date.UTC(2026, 5, 10, 15), tz)).toBe('2026-06-10');
  });

  it('evaluates soft, hard, early bonus, and late penalty deadlines', () => {
    const dueUtc = zonedDateTimeToUtcMs('2026-06-10', '18:00', tz)!;
    const softChore: Chore = {
      id: 'c1', title: 'Homework', icon: '📚', valueDb: 4, assignmentType: 'everyone',
      assignedKidIds: [], scheduleType: 'daily', deadlineMode: 'soft', dueTime: '18:00',
      onTimeBonusDb: 2, latePenaltyDb: 1, autoApprove: false, archived: false, createdAt: 1
    };

    // 1 hour before due -> due_soon + on-time bonus
    const before = evaluateDeadline(softChore, dueUtc - 60 * 60 * 1000, tz);
    expect(before.status).toBe('due_soon');
    expect(before.bonusAppliedDb).toBe(2);
    expect(before.effectiveValueDb).toBe(6);

    // 30 min after due -> overdue + late penalty
    const afterSoft = evaluateDeadline(softChore, dueUtc + 30 * 60 * 1000, tz);
    expect(afterSoft.status).toBe('overdue');
    expect(afterSoft.penaltyAppliedDb).toBe(1);
    expect(afterSoft.effectiveValueDb).toBe(3);

    // Hard deadline past due -> expired
    const hardChore: Chore = { ...softChore, deadlineMode: 'hard' };
    const afterHard = evaluateDeadline(hardChore, dueUtc + 30 * 60 * 1000, tz);
    expect(afterHard.status).toBe('expired');
    expect(afterHard.effectiveValueDb).toBe(0);
  });

  it('buckets chores properly for a kid and marks sibling-claimed bounties', () => {
    const now = Date.UTC(2026, 5, 10, 15, 0, 0);
    const data: RoomData = {
      settings: defaultSettings({ timeZone: tz }),
      kidOrder: ['maya', 'leo'],
      kids: {
        maya: { id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 0, streakBest: 0, badges: {} },
        leo: { id: 'leo', name: 'Leo', avatar: '🦖', color: '#38bdf8', streakCurrent: 0, streakBest: 0, badges: {} }
      },
      chores: {
        c1: { id: 'c1', title: 'Make Bed', icon: '🛏️', valueDb: 2, assignmentType: 'everyone', assignedKidIds: [], scheduleType: 'daily', deadlineMode: 'none', autoApprove: false, archived: false, createdAt: 1 },
        c2: { id: 'c2', title: 'Dishes', icon: '🍽️', valueDb: 5, assignmentType: 'bounty', assignedKidIds: [], scheduleType: 'daily', deadlineMode: 'none', autoApprove: false, archived: false, createdAt: 2 },
        c3: { id: 'c3', title: 'Leo Only', icon: '🧹', valueDb: 3, assignmentType: 'specific', assignedKidIds: ['leo'], scheduleType: 'daily', deadlineMode: 'none', autoApprove: false, archived: false, createdAt: 3 }
      },
      choreClaims: {
        'c2__2026-06-10': { id: 'c2__2026-06-10', choreId: 'c2', periodKey: '2026-06-10', kidId: 'leo', status: 'claimed', claimedAt: now }
      },
      rewards: {},
      redemptions: {},
      requests: {},
      ledger: {}
    };

    const mayaBuckets = getChoresForKid(data, 'maya', now, tz);
    expect(mayaBuckets.myChores.map((c) => c.chore.id)).toEqual(['c1']);
    expect(mayaBuckets.bounties[0].claimedByOtherKidName).toBe('Leo');
  });

  it('preserves 0 DB graduated baseline habits across normalizeRoomData and evaluateDeadline', () => {
    const habit: Chore = {
      id: 'h1',
      title: 'Brush Teeth',
      icon: '🪥',
      valueDb: 0,
      assignmentType: 'everyone',
      assignedKidIds: [],
      scheduleType: 'daily',
      deadlineMode: 'none',
      autoApprove: true,
      archived: false,
      createdAt: 1
    };

    const normalized = normalizeRoomData({ chores: { h1: habit } });
    expect(normalized.chores.h1.valueDb).toBe(0);

    const evalNoDeadline = evaluateDeadline(normalized.chores.h1, Date.UTC(2026, 5, 10, 15), tz);
    expect(evalNoDeadline.effectiveValueDb).toBe(0);

    const evalSoft = evaluateDeadline(
      { ...normalized.chores.h1, deadlineMode: 'soft', dueTime: '20:00' },
      zonedDateTimeToUtcMs('2026-06-10', '18:00', tz)!,
      tz
    );
    expect(evalSoft.effectiveValueDb).toBe(0);
  });
});
