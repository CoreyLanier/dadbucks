import { describe, expect, it } from 'vitest';
import { checkRewardEligibility, computeKidBalances } from './balances';
import { defaultSettings } from './normalize';
import type { RewardItem, RoomData } from '../types/dadbucks';

function makeRoom(overrides: Partial<RoomData> = {}): RoomData {
  return {
    settings: defaultSettings({ timeZone: 'America/Chicago' }),
    kidOrder: ['maya', 'leo'],
    kids: {
      maya: { id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 2, streakBest: 4, badges: {} },
      leo: { id: 'leo', name: 'Leo', avatar: '🦖', color: '#38bdf8', streakCurrent: 0, streakBest: 0, badges: {} }
    },
    chores: {},
    choreClaims: {},
    rewards: {},
    redemptions: {},
    requests: {},
    ledger: {},
    ...overrides
  };
}

describe('balances engine', () => {
  it('computes ledger, held, available, and weekly stats from ID-keyed records', () => {
    const now = Date.UTC(2026, 5, 10, 15, 0, 0);
    const oldMs = Date.UTC(2026, 4, 1, 15, 0, 0);
    const room = makeRoom({
      ledger: {
        l1: { id: 'l1', kidId: 'maya', type: 'chore_earned', amountDb: 10, note: 'Bed', createdAt: now, createdBy: 'parent' },
        l2: { id: 'l2', kidId: 'maya', type: 'bonus', amountDb: 5, note: 'Kindness', createdAt: now, createdBy: 'parent' },
        l3: { id: 'l3', kidId: 'maya', type: 'chore_earned', amountDb: 20, note: 'Old chore', createdAt: oldMs, createdBy: 'parent' },
        l4: { id: 'l4', kidId: 'maya', type: 'fine', amountDb: 3, note: 'Late', createdAt: now, createdBy: 'parent' },
        l5: { id: 'l5', kidId: 'leo', type: 'gift', amountDb: 50, note: 'Birthday', createdAt: now, createdBy: 'parent' }
      },
      redemptions: {
        r1: { id: 'r1', rewardId: 'rew1', rewardTitle: 'Movie', rewardIcon: '🎬', category: 'screen_time', kidId: 'maya', costDb: 12, status: 'pending', createdAt: now },
        r2: { id: 'r2', rewardId: 'rew1', rewardTitle: 'Movie', rewardIcon: '🎬', category: 'screen_time', kidId: 'maya', costDb: 8, status: 'declined', createdAt: now }
      },
      requests: {
        q1: { id: 'q1', type: 'transfer', fromKidId: 'maya', toKidId: 'leo', amountDb: 4, note: 'Thanks', status: 'pending', createdAt: now }
      }
    });

    const b = computeKidBalances(room, 'maya', now, 'America/Chicago');
    expect(b.ledgerDb).toBe(32); // 10 + 5 + 20 - 3
    expect(b.heldDb).toBe(16); // 12 pending redemption + 4 pending transfer
    expect(b.availableDb).toBe(16);
    expect(b.lifetimeEarnedDb).toBe(35);
    expect(b.lifetimeSpentDb).toBe(3);
    expect(b.weeklyEarnedDb).toBe(15);
    expect(b.weeklySpentDb).toBe(3);
    expect(b.weeklyChoresCompleted).toBe(1);
    expect(b.totalChoresCompleted).toBe(2);
  });

  it('enforces reward affordability, cooldown, stock, and kid eligibility', () => {
    const now = Date.UTC(2026, 5, 10, 15, 0, 0);
    const reward: RewardItem = {
      id: 'rew1',
      title: 'Ice Cream',
      icon: '🍦',
      costDb: 15,
      category: 'outings',
      featured: true,
      cooldownDays: 3,
      maxStock: 2,
      active: true,
      createdAt: now
    };
    const base = makeRoom({
      ledger: {
        l1: { id: 'l1', kidId: 'maya', type: 'chore_earned', amountDb: 20, note: 'Win', createdAt: now, createdBy: 'parent' }
      }
    });

    expect(checkRewardEligibility(base, 'maya', reward, now).eligible).toBe(true);

    // Cooldown block
    const onCooldown = makeRoom({
      ...base,
      redemptions: {
        r1: { id: 'r1', rewardId: 'rew1', rewardTitle: 'Ice Cream', rewardIcon: '🍦', category: 'outings', kidId: 'maya', costDb: 15, status: 'fulfilled', createdAt: now - 86_400_000 }
      }
    });
    const coolRes = checkRewardEligibility(onCooldown, 'maya', reward, now);
    expect(coolRes.eligible).toBe(false);
    expect(coolRes.reason).toBe('On cooldown');

    // Out of stock block
    const outOfStock = makeRoom({
      ...base,
      redemptions: {
        r1: { id: 'r1', rewardId: 'rew1', rewardTitle: 'Ice Cream', rewardIcon: '🍦', category: 'outings', kidId: 'leo', costDb: 15, status: 'fulfilled', createdAt: now - 10 * 86_400_000 },
        r2: { id: 'r2', rewardId: 'rew1', rewardTitle: 'Ice Cream', rewardIcon: '🍦', category: 'outings', kidId: 'leo', costDb: 15, status: 'pending', createdAt: now - 5 * 86_400_000 }
      }
    });
    const stockRes = checkRewardEligibility(outOfStock, 'maya', reward, now);
    expect(stockRes.eligible).toBe(false);
    expect(stockRes.reason).toBe('Out of stock');

    // Kid restriction
    const restricted = { ...reward, allowedKidIds: ['leo'] };
    expect(checkRewardEligibility(base, 'maya', restricted, now).reason).toBe('Not assigned to you');

    // Not enough available DB
    const expensive = { ...reward, costDb: 25 };
    const needRes = checkRewardEligibility(base, 'maya', expensive, now);
    expect(needRes.eligible).toBe(false);
    expect(needRes.missingDb).toBe(5);
  });

  it('counts approved 0 DB baseline habit claims without double-counting paid chores', () => {
    const now = Date.UTC(2026, 5, 10, 15, 0, 0);
    const oldMs = Date.UTC(2026, 4, 1, 15, 0, 0);
    const room = makeRoom({
      ledger: {
        l1: {
          id: 'l1',
          kidId: 'maya',
          type: 'chore_earned',
          amountDb: 5,
          note: 'Dishwasher',
          relatedId: 'paid_claim_1',
          createdAt: now,
          createdBy: 'parent'
        }
      },
      choreClaims: {
        paid_claim_1: {
          id: 'paid_claim_1',
          choreId: 'c1',
          periodKey: '2026-06-10',
          kidId: 'maya',
          status: 'approved',
          awardedDb: 5,
          submittedAt: now,
          resolvedAt: now
        },
        habit_this_week: {
          id: 'habit_this_week',
          choreId: 'h1',
          periodKey: '2026-06-10',
          kidId: 'maya',
          status: 'approved',
          awardedDb: 0,
          submittedAt: now,
          resolvedAt: now
        },
        habit_last_month: {
          id: 'habit_last_month',
          choreId: 'h1',
          periodKey: '2026-05-01',
          kidId: 'maya',
          status: 'approved',
          awardedDb: 0,
          submittedAt: oldMs,
          resolvedAt: oldMs
        }
      }
    });

    const b = computeKidBalances(room, 'maya', now, 'America/Chicago');
    expect(b.ledgerDb).toBe(5);
    expect(b.weeklyChoresCompleted).toBe(2); // paid_claim_1 + habit_this_week
    expect(b.totalChoresCompleted).toBe(3); // + habit_last_month
  });
});
