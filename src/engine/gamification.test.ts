import { describe, expect, it } from 'vitest';
import {
  computeKidStreakWithClaims,
  computeLeaderboard,
  computeUpdatedStreak,
  evaluateFamilyQuestProgress,
  evaluateNewBadges
} from './gamification';
import { getRoomWeekKey, zonedDateTimeToUtcMs } from './chores';
import { BADGE_CATALOG } from '../data/starterTemplates';
import { defaultSettings } from './normalize';
import type { KidProfile, RoomData } from '../types/dadbucks';

describe('gamification engine', () => {
  it('increments, preserves, and resets streaks properly', () => {
    const baseKid: KidProfile = {
      id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 2, streakBest: 2, lastChoreDate: '2026-06-10', badges: {}
    };
    expect(computeUpdatedStreak(baseKid, '2026-06-10')).toEqual({
      streakCurrent: 2, streakBest: 2, lastChoreDate: '2026-06-10'
    });
    expect(computeUpdatedStreak(baseKid, '2026-06-11')).toEqual({
      streakCurrent: 3, streakBest: 3, lastChoreDate: '2026-06-11'
    });
    expect(computeUpdatedStreak(baseKid, '2026-06-15')).toEqual({
      streakCurrent: 1, streakBest: 2, lastChoreDate: '2026-06-15'
    });
  });

  it('unlocks milestone badges and hides balances on leaderboard when disabled', () => {
    const now = Date.UTC(2026, 5, 10, 15, 0, 0);
    const data: RoomData = {
      settings: defaultSettings({ timeZone: 'America/Chicago', leaderboardShowBalances: false }),
      kidOrder: ['maya', 'leo'],
      kids: {
        maya: { id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 3, streakBest: 3, badges: {} },
        leo: { id: 'leo', name: 'Leo', avatar: '🦖', color: '#38bdf8', streakCurrent: 1, streakBest: 1, badges: {} }
      },
      chores: {},
      choreClaims: {},
      rewards: {},
      redemptions: {},
      requests: {},
      ledger: {
        l1: { id: 'l1', kidId: 'maya', type: 'chore_earned', amountDb: 55, note: 'Big win', createdAt: now, createdBy: 'parent' },
        l2: { id: 'l2', kidId: 'leo', type: 'bonus', amountDb: 10, note: 'Nice', createdAt: now, createdBy: 'parent' }
      }
    };

    const newly = evaluateNewBadges(data, 'maya', { wasOnTime: true, wasBounty: true, nowMs: now });
    expect(newly).toContain('first_chore');
    expect(newly).toContain('streak_3');
    expect(newly).toContain('early_bird');
    expect(newly).toContain('bounty_hunter');
    expect(newly).toContain('saver_50');

    const boardHidden = computeLeaderboard(data, now, 'America/Chicago', false);
    expect(boardHidden[0].kidId).toBe('maya');
    expect(boardHidden[0].balanceDb).toBeUndefined();

    const boardShown = computeLeaderboard(data, now, 'America/Chicago', true);
    expect(boardShown[0].balanceDb).toBe(55);
  });

  it('handles next-morning approval and out-of-order healing via computeKidStreakWithClaims', () => {
    const tz = 'America/Chicago';
    const baseKid: KidProfile = {
      id: 'maya',
      name: 'Maya',
      avatar: '🦊',
      color: '#10b981',
      streakCurrent: 2,
      streakBest: 2,
      lastChoreDate: '2026-06-10',
      badges: {}
    };

    // Submitted Thu 2026-06-11 at 20:30 CDT, approved Fri 2026-06-12 morning
    const thuNight = zonedDateTimeToUtcMs('2026-06-11', '20:30', tz)!;
    const nextMorningResult = computeKidStreakWithClaims(
      baseKid,
      {
        c_thu: {
          id: 'c_thu',
          choreId: 'chore_1',
          periodKey: '2026-06-11',
          kidId: 'maya',
          status: 'approved',
          submittedAt: thuNight,
          resolvedAt: zonedDateTimeToUtcMs('2026-06-12', '07:30', tz)!
        }
      },
      tz,
      '2026-06-11'
    );
    expect(nextMorningResult).toMatchObject({
      streakCurrent: 3,
      streakBest: 3,
      lastChoreDate: '2026-06-11'
    });

    // Out-of-order healing: Tuesday 2026-06-12 approved before Monday 2026-06-11
    const healed = computeKidStreakWithClaims(
      { ...baseKid, streakCurrent: 1, streakBest: 2, lastChoreDate: '2026-06-12' },
      {
        c_sun: {
          id: 'c_sun',
          choreId: 'chore_1',
          periodKey: '2026-06-10',
          kidId: 'maya',
          status: 'approved',
          submittedAt: zonedDateTimeToUtcMs('2026-06-10', '18:00', tz)!
        },
        c_sat: {
          id: 'c_sat',
          choreId: 'chore_1',
          periodKey: '2026-06-09',
          kidId: 'maya',
          status: 'approved',
          submittedAt: zonedDateTimeToUtcMs('2026-06-09', '18:00', tz)!
        },
        c_mon: {
          id: 'c_mon',
          choreId: 'chore_1',
          periodKey: '2026-06-11',
          kidId: 'maya',
          status: 'approved',
          submittedAt: zonedDateTimeToUtcMs('2026-06-11', '19:00', tz)!
        },
        c_tue: {
          id: 'c_tue',
          choreId: 'chore_1',
          periodKey: '2026-06-12',
          kidId: 'maya',
          status: 'approved',
          submittedAt: zonedDateTimeToUtcMs('2026-06-12', '17:00', tz)!
        }
      },
      tz,
      '2026-06-11'
    );
    expect(healed).toMatchObject({
      streakCurrent: 4,
      streakBest: 4,
      lastChoreDate: '2026-06-12'
    });
  });

  it('auto-deploys Streak Shields for saveable gaps, caps earned shields at 2, and does not waste shields on huge gaps', () => {
    const tz = 'America/Chicago';
    const kid: KidProfile = {
      id: 'maya',
      name: 'Maya',
      avatar: '🦊',
      color: '#10b981',
      streakCurrent: 5,
      streakBest: 5,
      streakShields: 1,
      streakShieldLastMilestone: 0,
      lastChoreDate: '2026-06-10',
      badges: {}
    };

    // Missed 3 unpaused days with only 1 shield -> streak resets to 1, shield is NOT wasted
    const bigGap = computeKidStreakWithClaims(kid, {}, tz, '2026-06-14');
    expect(bigGap.streakCurrent).toBe(1);
    expect(bigGap.streakShields).toBe(1);
    expect(bigGap.shieldUsedDates).toBeUndefined();

    // Already holding max 2 shields at day 6 -> day 7 stays capped at 2
    const capped = computeKidStreakWithClaims(
      { ...kid, streakCurrent: 6, streakBest: 6, streakShields: 2, streakShieldLastMilestone: 0 },
      {},
      tz,
      '2026-06-11'
    );
    expect(capped.streakCurrent).toBe(7);
    expect(capped.streakShields).toBe(2);
    expect(capped.streakShieldLastMilestone).toBe(7);
    expect(capped.shieldEarned).toBeUndefined();
  });

  it('supports expanded 24-badge catalog and evaluates Family Quest progress', () => {
    expect(BADGE_CATALOG).toHaveLength(24);
    const now = Date.UTC(2026, 5, 10, 15, 0, 0);
    const tz = 'America/Chicago';
    const data: RoomData = {
      settings: defaultSettings({ timeZone: tz }),
      kidOrder: ['maya', 'leo'],
      kids: {
        maya: { id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 30, streakBest: 30, streakShields: 1, badges: {} },
        leo: { id: 'leo', name: 'Leo', avatar: '🦖', color: '#38bdf8', streakCurrent: 1, streakBest: 1, badges: {} }
      },
      chores: {},
      choreClaims: {},
      rewards: {},
      redemptions: {},
      requests: {},
      familyQuest: {
        id: 'q1',
        weekKey: getRoomWeekKey(now, tz),
        title: 'Team Cleanup',
        icon: '🍕',
        metric: 'chores_completed',
        targetCount: 2,
        rewardLabel: 'Pizza Night',
        createdAt: now
      },
      ledger: {
        l1: { id: 'l1', kidId: 'maya', type: 'chore_earned', amountDb: 500, note: 'Vault', createdAt: now, createdBy: 'parent' },
        l2: { id: 'l2', kidId: 'leo', type: 'chore_earned', amountDb: 5, note: 'Help', createdAt: now, createdBy: 'parent' }
      }
    };

    const newly = evaluateNewBadges(data, 'maya', {
      wasChecklistComplete: true,
      wasGraduatedHabit: true,
      shieldEarned: true,
      redeemedFamilyReward: true,
      completedNamedGoal: true,
      completedCoopQuest: true,
      nowMs: now
    });
    expect(newly).toEqual(
      expect.arrayContaining([
        'streak_30',
        'shield_bearer',
        'checklist_pro',
        'habit_hero',
        'saver_250',
        'saver_500',
        'family_first',
        'goal_crusher',
        'coop_champion'
      ])
    );

    const progress = evaluateFamilyQuestProgress(data, now);
    expect(progress).not.toBeNull();
    expect(progress!.currentCount).toBe(2);
    expect(progress!.completed).toBe(true);
    expect(progress!.pct).toBe(100);
  });
});
