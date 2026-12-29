import type {
  ActorInfo,
  AvatarFrameId,
  BanknoteThemeId,
  Chore,
  CustomGoal,
  FamilyQuest,
  LedgerEntry,
  MysteryBounty,
  RoomData
} from '../../types/dadbucks';
import { computeKidBalances } from '../balances';
import { getRoomWeekKey } from '../chores';
import { computeGoalMatchBreakdown, MAX_PARENT_MATCH_PCT } from '../economy';
import { evaluateFamilyQuestProgress, evaluateNewBadges } from '../gamification';
import { generateId, normalizeRoomData } from '../normalize';
import { getKidCosmeticUnlocks } from '../rituals';
import type { FamilyQuestInput, MutationPlan, MysteryBountyInput } from './types';

export function buildSetKidGoalMutation(
  currentData: RoomData,
  kidId: string,
  input: { activeGoalId?: string | null; customGoal?: CustomGoal | null }
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const kid = nextData.kids[kidId];
  const rtdbUpdates: Record<string, unknown> = {};

  if (input.activeGoalId !== undefined) {
    if (kid) {
      kid.activeGoalId = input.activeGoalId || undefined;
      if (input.activeGoalId) kid.customGoal = undefined;
    }
    rtdbUpdates[`data/kids/${kidId}/activeGoalId`] = input.activeGoalId || null;
    if (input.activeGoalId) rtdbUpdates[`data/kids/${kidId}/customGoal`] = null;
  }

  if (input.customGoal !== undefined) {
    if (input.customGoal) {
      const cleanGoal: CustomGoal = {
        title: input.customGoal.title.trim().slice(0, 80),
        icon: (input.customGoal.icon || '🎯').trim().slice(0, 12),
        targetDb: Math.max(1, Math.round(input.customGoal.targetDb))
      };
      if (
        typeof input.customGoal.retailPriceUsd === 'number' &&
        Number.isFinite(input.customGoal.retailPriceUsd) &&
        input.customGoal.retailPriceUsd > 0
      ) {
        cleanGoal.retailPriceUsd = Math.round(input.customGoal.retailPriceUsd * 100) / 100;
      }
      if (
        input.customGoal.rateDbPerUsd === 10 ||
        input.customGoal.rateDbPerUsd === 12 ||
        input.customGoal.rateDbPerUsd === 20
      ) {
        cleanGoal.rateDbPerUsd = input.customGoal.rateDbPerUsd;
      }
      if (kid) {
        kid.customGoal = cleanGoal;
        kid.activeGoalId = undefined;
      }
      rtdbUpdates[`data/kids/${kidId}/customGoal`] = cleanGoal;
      rtdbUpdates[`data/kids/${kidId}/activeGoalId`] = null;
    } else {
      if (kid) kid.customGoal = undefined;
      rtdbUpdates[`data/kids/${kidId}/customGoal`] = null;
    }
  }

  return { nextData, rtdbUpdates, result: undefined };
}

export function buildApproveKidGoalMutation(
  currentData: RoomData,
  kidId: string,
  options: { targetDb?: number; parentMatchPct?: number },
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const kid = nextData.kids[kidId];
  if (!kid || !kid.customGoal) throw new Error('No Named Big Goal found for this child.');

  const nextTarget =
    options.targetDb !== undefined
      ? Math.max(1, Math.round(options.targetDb))
      : kid.customGoal.targetDb;
  const nextMatchPct = Math.min(
    MAX_PARENT_MATCH_PCT,
    Math.max(0, Math.round(options.parentMatchPct ?? kid.customGoal.parentMatchPct ?? 0))
  );

  const updatedGoal: CustomGoal = {
    ...kid.customGoal,
    targetDb: nextTarget,
    parentApproved: true,
    parentMatchPct: nextMatchPct
  };
  kid.customGoal = updatedGoal;

  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/kids/${kidId}/customGoal`]: updatedGoal
    },
    alert: {
      type: 'goal_fulfilled',
      targetRole: 'kid',
      kidId,
      title: `Goal Approved: ${updatedGoal.title}!`,
      body:
        nextMatchPct > 0
          ? `${nextMatchPct}% Parent Savings Match unlocked${actor?.label ? ` by ${actor.label}` : ''}!`
          : `Locked in at ${nextTarget} DB. Keep saving!`,
      celebrate: true
    },
    result: undefined
  };
}

export function buildFulfillNamedGoalMutation(
  currentData: RoomData,
  kidId: string,
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<{ matchDb: number; kidShareDb: number; newBadges: string[] }> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const kid = nextData.kids[kidId];
  if (!kid || !kid.customGoal) throw new Error('No Named Big Goal found for this child.');
  if (!kid.customGoal.parentApproved) {
    throw new Error('Approve this Named Big Goal first before fulfilling.');
  }

  const goal = kid.customGoal;
  const breakdown = computeGoalMatchBreakdown(goal);
  const bal = computeKidBalances(nextData, kidId, nowMs, nextData.settings.timeZone);
  if (bal.availableDb < breakdown.kidShareDb) {
    throw new Error(
      `${kid.name} needs ${breakdown.kidShareDb} DB available (has ${bal.availableDb} DB).`
    );
  }

  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: nowMs,
    [`data/kids/${kidId}/customGoal`]: null
  };

  if (breakdown.matchDb > 0) {
    const matchTxId = generateId('tx');
    const matchEntry: LedgerEntry = {
      id: matchTxId,
      kidId,
      type: 'bonus',
      amountDb: breakdown.matchDb,
      note: `Savings Match (${breakdown.parentMatchPct}%): ${goal.title}`,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    nextData.ledger[matchTxId] = matchEntry;
    rtdbUpdates[`data/ledger/${matchTxId}`] = matchEntry;
  }

  const spendTxId = generateId('tx');
  const spendEntry: LedgerEntry = {
    id: spendTxId,
    kidId,
    type: 'custom_spend',
    amountDb: breakdown.targetDb,
    note: `Named Big Goal: ${goal.title}`,
    createdAt: nowMs + 1,
    createdBy: 'parent',
    actorUid: actor?.uid,
    actorLabel: actor?.label
  };
  nextData.ledger[spendTxId] = spendEntry;
  rtdbUpdates[`data/ledger/${spendTxId}`] = spendEntry;

  kid.customGoal = undefined;
  const newBadges = evaluateNewBadges(nextData, kidId, {
    completedNamedGoal: true,
    nowMs
  });
  for (const b of newBadges) {
    kid.badges[b] = nowMs;
    rtdbUpdates[`data/kids/${kidId}/badges/${b}`] = nowMs;
  }

  return {
    nextData,
    rtdbUpdates,
    alert: {
      type: 'goal_fulfilled',
      targetRole: 'all',
      kidId,
      title: `Goal Crushed: ${goal.title}!`,
      body:
        breakdown.matchDb > 0
          ? `${kid.name} saved ${breakdown.kidShareDb} DB + Parent matched ${breakdown.matchDb} DB!`
          : `${kid.name} achieved their ${breakdown.targetDb} DB goal!`,
      celebrate: true
    },
    result: { matchDb: breakdown.matchDb, kidShareDb: breakdown.kidShareDb, newBadges }
  };
}

export function buildSetFamilyQuestMutation(
  currentData: RoomData,
  input: FamilyQuestInput | null,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  if (!input) {
    nextData.familyQuest = undefined;
    return {
      nextData,
      rtdbUpdates: {
        updatedAt: nowMs,
        'data/familyQuest': null
      },
      result: undefined
    };
  }

  const quest: FamilyQuest = {
    id: generateId('quest'),
    weekKey: getRoomWeekKey(nowMs, nextData.settings.timeZone),
    title: input.title.trim().slice(0, 100) || 'Weekly Family Quest',
    icon: (input.icon || '🤝').trim().slice(0, 12),
    metric: input.metric === 'db_earned' ? 'db_earned' : 'chores_completed',
    targetCount: Math.max(1, Math.round(input.targetCount || 1)),
    rewardLabel: input.rewardLabel.trim().slice(0, 100) || 'Family Celebration',
    bonusDbPerKid:
      input.bonusDbPerKid && input.bonusDbPerKid > 0
        ? Math.min(20, Math.round(input.bonusDbPerKid))
        : undefined,
    createdAt: nowMs
  };
  nextData.familyQuest = quest;

  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      'data/familyQuest': quest
    },
    alert: {
      type: 'family_quest',
      targetRole: 'all',
      title: `New Family Quest: ${quest.icon} ${quest.title}`,
      body: `Work together for: ${quest.rewardLabel}!`
    },
    result: undefined
  };
}

export function buildClaimFamilyQuestMutation(
  currentData: RoomData,
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<{ bonusDbPerKid: number; rewardedKids: number }> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const progress = evaluateFamilyQuestProgress(nextData, nowMs);
  if (!progress) throw new Error('No active Family Quest.');
  if (progress.quest.claimedAt) throw new Error('This Family Quest reward was already claimed.');
  if (!progress.completed) throw new Error('Quest goal has not been reached yet.');

  const bonusDbPerKid = Math.max(0, Math.round(progress.quest.bonusDbPerKid ?? 0));
  const updatedQuest: FamilyQuest = {
    ...progress.quest,
    claimedAt: nowMs,
    claimedByLabel: actor?.label?.trim().slice(0, 60) || 'Parent'
  };
  nextData.familyQuest = updatedQuest;

  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: nowMs,
    'data/familyQuest': updatedQuest
  };

  let rewardedKids = 0;
  for (const contrib of progress.perKidContributions) {
    const kid = nextData.kids[contrib.kidId];
    if (!kid) continue;

    if (bonusDbPerKid > 0) {
      const txId = generateId('tx');
      const entry: LedgerEntry = {
        id: txId,
        kidId: kid.id,
        type: 'bonus',
        amountDb: bonusDbPerKid,
        note: `Family Quest Bonus: ${updatedQuest.title}`,
        createdAt: nowMs,
        createdBy: 'parent',
        actorUid: actor?.uid,
        actorLabel: actor?.label
      };
      nextData.ledger[txId] = entry;
      rtdbUpdates[`data/ledger/${txId}`] = entry;
      rewardedKids += 1;
    }

    if (contrib.count > 0) {
      const badges = evaluateNewBadges(nextData, kid.id, {
        completedCoopQuest: true,
        nowMs
      });
      for (const b of badges) {
        kid.badges[b] = nowMs;
        rtdbUpdates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
      }
    }
  }

  return {
    nextData,
    rtdbUpdates,
    alert: {
      type: 'family_quest',
      targetRole: 'all',
      title: `Family Quest Complete! ${updatedQuest.icon}`,
      body:
        bonusDbPerKid > 0
          ? `${updatedQuest.rewardLabel} unlocked + ${bonusDbPerKid} DB bonus each!`
          : `${updatedQuest.rewardLabel} unlocked!`,
      celebrate: true
    },
    result: { bonusDbPerKid, rewardedKids }
  };
}

/**
 * GAME-04: Parent drops or clears a Weekend Mystery Bounty ("Golden Envelope").
 */
export function buildSetMysteryBountyMutation(
  currentData: RoomData,
  input: MysteryBountyInput | null,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  if (!input) {
    const prevChoreId = nextData.mysteryBounty?.choreId;
    nextData.mysteryBounty = undefined;
    const rtdbUpdates: Record<string, unknown> = {
      updatedAt: nowMs,
      'data/mysteryBounty': null
    };
    if (prevChoreId && nextData.chores[prevChoreId]) {
      nextData.chores[prevChoreId].archived = true;
      rtdbUpdates[`data/chores/${prevChoreId}/archived`] = true;
    }
    return { nextData, rtdbUpdates, result: undefined };
  }

  const choreId = generateId('mystery_chore');
  const cleanTitle = input.title.trim().slice(0, 80) || 'Mystery Weekend Bounty';
  const cleanDesc = input.description.trim().slice(0, 180);
  const cleanIcon = (input.icon || '✉️').trim().slice(0, 12);
  const cleanValue = Math.max(1, Math.min(30, Math.round(input.valueDb || 5)));

  const chore: Chore = {
    id: choreId,
    title: cleanTitle,
    description: cleanDesc || undefined,
    icon: cleanIcon,
    valueDb: cleanValue,
    assignmentType: 'bounty',
    assignedKidIds: [],
    scheduleType: 'once',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false,
    archived: false,
    createdAt: nowMs
  };

  const mystery: MysteryBounty = {
    id: generateId('mystery'),
    weekKey: getRoomWeekKey(nowMs, nextData.settings.timeZone),
    title: cleanTitle,
    description: cleanDesc,
    icon: cleanIcon,
    valueDb: cleanValue,
    choreId,
    createdAt: nowMs
  };

  nextData.chores[choreId] = chore;
  nextData.mysteryBounty = mystery;

  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/chores/${choreId}`]: chore,
      'data/mysteryBounty': mystery
    },
    alert: {
      type: 'mystery_bounty',
      targetRole: 'all',
      title: '✉️ Golden Envelope Dropped!',
      body: 'A Weekend Mystery Bounty is waiting — tap to open and reveal!'
    },
    result: undefined
  };
}

/**
 * GAME-04: Kid (or parent) opens the sealed Golden Envelope.
 */
export function buildRevealMysteryBountyMutation(
  currentData: RoomData,
  kidId: string,
  nowMs = Date.now()
): MutationPlan<MysteryBounty> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const mystery = nextData.mysteryBounty;
  if (!mystery) throw new Error('No Mystery Bounty envelope is active.');
  if (mystery.revealedAt) return { nextData, rtdbUpdates: {}, result: mystery };

  const revealed: MysteryBounty = {
    ...mystery,
    revealedAt: nowMs,
    revealedByKidId: kidId
  };
  nextData.mysteryBounty = revealed;
  const kidName = nextData.kids[kidId]?.name ?? 'Someone';

  return {
    nextData,
    rtdbUpdates: {
      'data/mysteryBounty/revealedAt': nowMs,
      'data/mysteryBounty/revealedByKidId': kidId
    },
    alert: {
      type: 'mystery_bounty',
      targetRole: 'all',
      kidId,
      title: `${kidName} opened the Golden Envelope!`,
      body: `${revealed.icon} ${revealed.title} (+${revealed.valueDb} DB bounty)!`,
      celebrate: true
    },
    result: revealed
  };
}

/**
 * KID-06: Equip an unlocked Banknote Foil Theme and/or Avatar Frame.
 */
export function buildSetKidCosmeticsMutation(
  currentData: RoomData,
  kidId: string,
  patch: { banknoteTheme?: BanknoteThemeId; avatarFrame?: AvatarFrameId },
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const kid = nextData.kids[kidId];
  if (!kid) throw new Error('Child profile not found.');

  const unlocks = getKidCosmeticUnlocks(nextData, kidId, nowMs);
  const rtdbUpdates: Record<string, unknown> = {};

  if (patch.banknoteTheme !== undefined) {
    const target = unlocks.themes.find((t) => t.id === patch.banknoteTheme);
    if (!target || !target.unlocked) {
      throw new Error('This banknote foil theme is still locked.');
    }
    kid.banknoteTheme = patch.banknoteTheme;
    rtdbUpdates[`data/kids/${kidId}/banknoteTheme`] = patch.banknoteTheme;
  }

  if (patch.avatarFrame !== undefined) {
    const target = unlocks.frames.find((f) => f.id === patch.avatarFrame);
    if (!target || !target.unlocked) {
      throw new Error('This avatar frame is still locked.');
    }
    kid.avatarFrame = patch.avatarFrame;
    rtdbUpdates[`data/kids/${kidId}/avatarFrame`] = patch.avatarFrame;
  }

  return { nextData, rtdbUpdates, result: undefined };
}
