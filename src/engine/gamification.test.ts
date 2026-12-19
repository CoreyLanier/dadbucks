import { describe, expect, it } from 'vitest';
import { computeLeaderboard, computeUpdatedStreak, evaluateNewBadges } from './gamification';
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
});
