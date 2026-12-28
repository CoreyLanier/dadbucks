import type {
  AvatarFrameId,
  BanknoteThemeId,
  RoomData
} from '../types/dadbucks';
import { computeKidBalances } from './balances';
import { getDayOfWeek, getRoomWeekKey } from './chores';
import { computeEconomyHealth, computeHabitGraduationSuggestions } from './economy';
import { evaluateFamilyQuestProgress, type FamilyQuestProgress } from './gamification';

export interface BanknoteThemeMeta {
  id: BanknoteThemeId;
  name: string;
  icon: string;
  unlockHint: string;
}

export interface AvatarFrameMeta {
  id: AvatarFrameId;
  name: string;
  icon: string;
  unlockHint: string;
}

export const BANKNOTE_THEMES: BanknoteThemeMeta[] = [
  {
    id: 'classic_mint',
    name: 'Classic Mint',
    icon: '💵',
    unlockHint: 'Default family banknote'
  },
  {
    id: 'gold_bullion',
    name: 'Gold Bullion Foil',
    icon: '🪙',
    unlockHint: 'Earn 50+ lifetime DB or unlock Smart Saver'
  },
  {
    id: 'aurora_holo',
    name: 'Holographic Aurora',
    icon: '🌈',
    unlockHint: 'Reach a 7-day chore streak'
  },
  {
    id: 'midnight_sapphire',
    name: 'Midnight Sapphire',
    icon: '🌌',
    unlockHint: 'Complete 10+ chores'
  },
  {
    id: 'crimson_royal',
    name: 'Royal Treasury',
    icon: '👑',
    unlockHint: 'Unlock 5+ badges'
  }
];

export const AVATAR_FRAMES: AvatarFrameMeta[] = [
  {
    id: 'none',
    name: 'Classic',
    icon: '⚪',
    unlockHint: 'Default frame'
  },
  {
    id: 'emerald_ring',
    name: 'Mint Ring',
    icon: '💚',
    unlockHint: 'Complete your first chore'
  },
  {
    id: 'flame_aura',
    name: 'Streak Flame',
    icon: '🔥',
    unlockHint: 'Reach a 3-day chore streak'
  },
  {
    id: 'gold_laurel',
    name: 'Golden Laurel',
    icon: '🏆',
    unlockHint: 'Earn 100+ lifetime DB or unlock Dadbucks Vault'
  },
  {
    id: 'diamond_prism',
    name: 'Diamond Prism',
    icon: '💎',
    unlockHint: 'Unlock 8+ badges'
  }
];

export interface CosmeticUnlockState<T extends string> {
  id: T;
  name: string;
  icon: string;
  unlockHint: string;
  unlocked: boolean;
}

/**
 * Computes milestone-based Banknote Foil Theme & Avatar Frame unlocks (`KID-06`).
 * Unlocks are earned via real effort milestones (zero DB inflation).
 */
export function getKidCosmeticUnlocks(
  data: RoomData,
  kidId: string,
  nowMs = Date.now()
): {
  themes: Array<CosmeticUnlockState<BanknoteThemeId>>;
  frames: Array<CosmeticUnlockState<AvatarFrameId>>;
} {
  const kid = data.kids[kidId];
  const badges = kid?.badges ?? {};
  const badgeCount = Object.keys(badges).length;
  const bestStreak = Math.max(kid?.streakCurrent ?? 0, kid?.streakBest ?? 0);
  const bal = kid
    ? computeKidBalances(data, kidId, nowMs, data.settings.timeZone)
    : {
        lifetimeEarnedDb: 0,
        totalChoresCompleted: 0,
        ledgerDb: 0
      };

  const themeUnlocked: Record<BanknoteThemeId, boolean> = {
    classic_mint: true,
    gold_bullion: Boolean(badges.saver_50) || bal.lifetimeEarnedDb >= 50 || bal.ledgerDb >= 50,
    aurora_holo: Boolean(badges.streak_7) || bestStreak >= 7,
    midnight_sapphire: Boolean(badges.chore_10) || bal.totalChoresCompleted >= 10,
    crimson_royal: badgeCount >= 5
  };

  const frameUnlocked: Record<AvatarFrameId, boolean> = {
    none: true,
    emerald_ring: Boolean(badges.first_chore) || bal.totalChoresCompleted >= 1,
    flame_aura: Boolean(badges.streak_3) || bestStreak >= 3,
    gold_laurel: Boolean(badges.saver_100) || bal.lifetimeEarnedDb >= 100 || bal.ledgerDb >= 100,
    diamond_prism: badgeCount >= 8
  };

  return {
    themes: BANKNOTE_THEMES.map((t) => ({ ...t, unlocked: themeUnlocked[t.id] })),
    frames: AVATAR_FRAMES.map((f) => ({ ...f, unlocked: frameUnlocked[f.id] }))
  };
}

export interface MysteryBountyCard {
  title: string;
  description: string;
  icon: string;
  valueDb: number;
}

/**
 * Curated Weekend Mystery Bounties ("Golden Envelope" — `GAME-04`).
 * Calibrated to Economy Constitution (4–10 DB one-off initiative bounties).
 */
export const MYSTERY_BOUNTY_DECK: MysteryBountyCard[] = [
  {
    title: 'Car Floor-Mat Shakeout & Trash Sweep',
    description: 'Clear stray wrappers, shake out floor mats, and tidy the back seat (~15 min).',
    icon: '🚗',
    valueDb: 6
  },
  {
    title: 'Pantry & Snack Bin Organizer',
    description: 'Line up snacks, toss empty boxes, and wipe one pantry shelf (~15 min).',
    icon: '🥫',
    valueDb: 5
  },
  {
    title: 'Board Game & Bookshelf Reset',
    description: 'Stack board games neatly and straighten books in the living room (~15 min).',
    icon: '🎲',
    valueDb: 5
  },
  {
    title: 'Porch & Entryway Shoe Patrol',
    description: 'Line up all shoes, sweep the welcome mat, and clear stray jackets (~10 min).',
    icon: '👟',
    valueDb: 4
  },
  {
    title: 'Kitchen Cabinet & Handle Polish',
    description: 'Wipe fingerprints off kitchen cabinet doors, fridge handle, and light switches (~15 min).',
    icon: '✨',
    valueDb: 6
  },
  {
    title: 'Backyard / Patio Treasure Sweep',
    description: 'Pick up stray toys, sticks, and sports gear outside (~20 min).',
    icon: '🌿',
    valueDb: 7
  },
  {
    title: 'Weekend Breakfast Sous-Chef',
    description: 'Help mix pancakes/eggs, set the table, and clear breakfast dishes (~25 min).',
    icon: '🥞',
    valueDb: 8
  },
  {
    title: 'Couch Cushion & Blanket Fort Detangle',
    description: 'Fold throw blankets, fluff cushions, and vacuum crumbs off the sofa (~20 min).',
    icon: '🛋️',
    valueDb: 7
  }
];

export interface SundayKidHighlight {
  kidId: string;
  name: string;
  avatar: string;
  avatarFrame: AvatarFrameId;
  weeklyChores: number;
  weeklyEarnedDb: number;
  weeklySpentDb: number;
  availableDb: number;
  streakCurrent: number;
  streakShields: number;
  newBadgesThisWeek: string[];
  goalTitle?: string;
  goalPct?: number;
}

export interface SundayMintReviewSummary {
  weekKey: string;
  isSunday: boolean;
  alreadyReviewedThisWeek: boolean;
  totalWeeklyChores: number;
  totalWeeklyEarnedDb: number;
  pendingApprovalsCount: number;
  economyStatus: 'healthy' | 'watch' | 'warning';
  economyWarningsCount: number;
  graduationSuggestionsCount: number;
  questProgress: FamilyQuestProgress | null;
  kids: SundayKidHighlight[];
}

/**
 * Computes the 60-Second "Sunday Family Mint Review" snapshot (`PAR-04`).
 */
export function computeSundayMintReview(
  data: RoomData,
  nowMs = Date.now()
): SundayMintReviewSummary {
  const tz = data.settings.timeZone || 'America/Chicago';
  const weekKey = getRoomWeekKey(nowMs, tz);
  const isSunday = getDayOfWeek(nowMs, tz) === 0;
  const alreadyReviewedThisWeek = data.settings.lastMintReviewWeekKey === weekKey;

  const health = computeEconomyHealth(data, nowMs);
  const grad = computeHabitGraduationSuggestions(data, nowMs);
  const questProgress = evaluateFamilyQuestProgress(data, nowMs);

  const pendingApprovalsCount =
    Object.values(data.choreClaims).filter((c) => c.status === 'pending_approval').length +
    Object.values(data.redemptions).filter((r) => r.status === 'pending' || r.status === 'approved').length +
    Object.values(data.requests).filter((q) => q.status === 'pending').length;

  const kids: SundayKidHighlight[] = data.kidOrder
    .map((id) => data.kids[id])
    .filter((k): k is NonNullable<typeof k> => Boolean(k))
    .map((kid) => {
      const bal = computeKidBalances(data, kid.id, nowMs, tz);
      const newBadgesThisWeek = Object.entries(kid.badges ?? {})
        .filter(([, unlockedAt]) => getRoomWeekKey(unlockedAt, tz) === weekKey)
        .map(([badgeId]) => badgeId);

      const pinnedReward = kid.activeGoalId ? data.rewards[kid.activeGoalId] : undefined;
      const goal = pinnedReward
        ? { title: pinnedReward.title, targetDb: pinnedReward.costDb }
        : kid.customGoal
          ? { title: kid.customGoal.title, targetDb: kid.customGoal.targetDb }
          : undefined;

      const goalPct = goal
        ? Math.min(100, Math.max(0, Math.round((Math.max(0, bal.availableDb) / Math.max(1, goal.targetDb)) * 100)))
        : undefined;

      return {
        kidId: kid.id,
        name: kid.name,
        avatar: kid.avatar,
        avatarFrame: kid.avatarFrame ?? 'none',
        weeklyChores: bal.weeklyChoresCompleted,
        weeklyEarnedDb: bal.weeklyEarnedDb,
        weeklySpentDb: bal.weeklySpentDb,
        availableDb: bal.availableDb,
        streakCurrent: kid.streakCurrent || 0,
        streakShields: kid.streakShields ?? 0,
        newBadgesThisWeek,
        goalTitle: goal?.title,
        goalPct
      };
    });

  const totalWeeklyChores = kids.reduce((s, k) => s + k.weeklyChores, 0);
  const totalWeeklyEarnedDb = kids.reduce((s, k) => s + k.weeklyEarnedDb, 0);

  return {
    weekKey,
    isSunday,
    alreadyReviewedThisWeek,
    totalWeeklyChores,
    totalWeeklyEarnedDb,
    pendingApprovalsCount,
    economyStatus: health.overallStatus,
    economyWarningsCount: health.warnings.length,
    graduationSuggestionsCount: grad.suggestions.length,
    questProgress,
    kids
  };
}
