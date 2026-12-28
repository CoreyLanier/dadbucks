import { describe, expect, it } from 'vitest';
import { getChoresForKid } from './chores';
import {
  buildRevealMysteryBountyMutation,
  buildSetKidCosmeticsMutation,
  buildSetMysteryBountyMutation
} from './mutations';
import { defaultSettings } from './normalize';
import { computeSundayMintReview, getKidCosmeticUnlocks } from './rituals';
import type { RoomData } from '../types/dadbucks';

function makePhase3Room(): RoomData {
  const now = Date.UTC(2026, 5, 14, 18, 0, 0); // Sunday 2026-06-14 in America/Chicago
  return {
    settings: defaultSettings({ timeZone: 'America/Chicago' }),
    kidOrder: ['maya', 'leo'],
    kids: {
      maya: {
        id: 'maya',
        name: 'Maya',
        avatar: '🦊',
        color: '#10b981',
        streakCurrent: 7,
        streakBest: 7,
        streakShields: 1,
        badges: {
          first_chore: now - 86_400_000,
          streak_3: now - 86_400_000,
          streak_7: now,
          saver_50: now
        }
      },
      leo: {
        id: 'leo',
        name: 'Leo',
        avatar: '🦖',
        color: '#38bdf8',
        streakCurrent: 1,
        streakBest: 1,
        streakShields: 0,
        badges: {}
      }
    },
    chores: {},
    choreClaims: {},
    rewards: {},
    redemptions: {},
    requests: {},
    ledger: {
      l1: {
        id: 'l1',
        kidId: 'maya',
        type: 'chore_earned',
        amountDb: 60,
        note: 'Big week',
        createdAt: now,
        createdBy: 'parent'
      }
    }
  };
}

describe('Phase 3 rituals, Golden Envelope & cosmetics engine', () => {
  it('computes Sunday Family Mint Review highlights accurately (PAR-04)', () => {
    const now = Date.UTC(2026, 5, 14, 18, 0, 0); // Sunday in America/Chicago
    const room = makePhase3Room();
    const review = computeSundayMintReview(room, now);

    expect(review.isSunday).toBe(true);
    expect(review.alreadyReviewedThisWeek).toBe(false);
    expect(review.totalWeeklyChores).toBe(1);
    expect(review.totalWeeklyEarnedDb).toBe(60);
    const maya = review.kids.find((k) => k.kidId === 'maya')!;
    expect(maya.newBadgesThisWeek.length).toBeGreaterThanOrEqual(2);
  });

  it('hides sealed Golden Envelope chore until revealed, then exposes it as a bounty (GAME-04)', () => {
    const now = Date.UTC(2026, 5, 13, 16, 0, 0);
    const room = makePhase3Room();

    const dropped = buildSetMysteryBountyMutation(
      room,
      {
        title: 'Pantry Organizer',
        description: 'Organize snack bins',
        icon: '🥫',
        valueDb: 6
      },
      now
    );
    expect(dropped.nextData.mysteryBounty?.revealedAt).toBeUndefined();
    const mysteryChoreId = dropped.nextData.mysteryBounty!.choreId;

    // Hidden from kid bounties while sealed
    const beforeReveal = getChoresForKid(dropped.nextData, 'maya', now, 'America/Chicago');
    expect(beforeReveal.bounties.some((b) => b.chore.id === mysteryChoreId)).toBe(false);

    // Kid reveals envelope (no root updatedAt!)
    const revealed = buildRevealMysteryBountyMutation(dropped.nextData, 'maya', now + 5000);
    expect(revealed.rtdbUpdates.updatedAt).toBeUndefined();
    expect(revealed.nextData.mysteryBounty?.revealedByKidId).toBe('maya');

    // Now visible in kid bounties!
    const afterReveal = getChoresForKid(revealed.nextData, 'maya', now + 5000, 'America/Chicago');
    expect(afterReveal.bounties.some((b) => b.chore.id === mysteryChoreId)).toBe(true);
  });

  it('evaluates milestone cosmetic unlocks and prevents equipping locked items (KID-06)', () => {
    const now = Date.UTC(2026, 5, 14, 18, 0, 0);
    const room = makePhase3Room();

    const mayaUnlocks = getKidCosmeticUnlocks(room, 'maya', now);
    expect(mayaUnlocks.themes.find((t) => t.id === 'gold_bullion')?.unlocked).toBe(true);
    expect(mayaUnlocks.themes.find((t) => t.id === 'aurora_holo')?.unlocked).toBe(true);
    expect(mayaUnlocks.themes.find((t) => t.id === 'crimson_royal')?.unlocked).toBe(false); // only 4 badges

    // Equip unlocked theme + frame -> succeeds with no root updatedAt
    const equip = buildSetKidCosmeticsMutation(
      room,
      'maya',
      { banknoteTheme: 'aurora_holo', avatarFrame: 'flame_aura' },
      now
    );
    expect(equip.rtdbUpdates.updatedAt).toBeUndefined();
    expect(equip.nextData.kids.maya.banknoteTheme).toBe('aurora_holo');
    expect(equip.nextData.kids.maya.avatarFrame).toBe('flame_aura');

    // Equip locked theme -> throws
    expect(() =>
      buildSetKidCosmeticsMutation(room, 'leo', { banknoteTheme: 'gold_bullion' }, now)
    ).toThrow(/still locked/i);
  });
});
