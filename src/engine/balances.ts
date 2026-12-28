import type {
  KidBalances,
  LedgerEntryType,
  RewardEligibility,
  RewardItem,
  RoomData
} from '../types/dadbucks';
import { getRoomWeekKey } from './chores';

const CREDIT_TYPES = new Set<LedgerEntryType>([
  'chore_earned',
  'bonus',
  'gift',
  'transfer_in',
  'iou_advance'
]);

export function isCreditType(type: LedgerEntryType): boolean {
  return CREDIT_TYPES.has(type);
}

export function computeKidBalances(
  data: RoomData,
  kidId: string,
  nowMs = Date.now(),
  timeZone = data.settings.timeZone || 'America/Chicago'
): KidBalances {
  const currentWeekKey = getRoomWeekKey(nowMs, timeZone);

  let ledgerDb = 0;
  let lifetimeEarnedDb = 0;
  let lifetimeSpentDb = 0;
  let weeklyEarnedDb = 0;
  let weeklySpentDb = 0;
  let weeklyChoresCompleted = 0;
  let totalChoresCompleted = 0;
  let iouAdvanceDb = 0;
  let iouRepayDb = 0;
  const creditedClaimIds = new Set<string>();

  for (const entry of Object.values(data.ledger)) {
    if (entry.kidId !== kidId) continue;
    const amt = Math.max(0, Math.round(Number(entry.amountDb) || 0));
    const inThisWeek = getRoomWeekKey(entry.createdAt, timeZone) === currentWeekKey;

    if (isCreditType(entry.type)) {
      ledgerDb += amt;
      if (entry.type === 'iou_advance') {
        iouAdvanceDb += amt;
      }
      if (entry.type === 'chore_earned' || entry.type === 'bonus' || entry.type === 'gift') {
        lifetimeEarnedDb += amt;
        if (inThisWeek) weeklyEarnedDb += amt;
      }
      if (entry.type === 'chore_earned') {
        totalChoresCompleted += 1;
        if (inThisWeek) weeklyChoresCompleted += 1;
        if (entry.relatedId) creditedClaimIds.add(entry.relatedId);
      }
    } else {
      ledgerDb -= amt;
      if (entry.type === 'iou_repay') {
        iouRepayDb += amt;
      }
      if (entry.type === 'redemption' || entry.type === 'custom_spend' || entry.type === 'fine') {
        lifetimeSpentDb += amt;
        if (inThisWeek) weeklySpentDb += amt;
      }
    }
  }

  // Count approved 0 DB graduated baseline habits (which skip money ledger rows)
  for (const claim of Object.values(data.choreClaims)) {
    if (claim.kidId !== kidId || claim.status !== 'approved') continue;
    if (creditedClaimIds.has(claim.id)) continue;
    totalChoresCompleted += 1;
    const claimTs = claim.submittedAt ?? claim.resolvedAt ?? claim.claimedAt ?? 0;
    if (claimTs > 0 && getRoomWeekKey(claimTs, timeZone) === currentWeekKey) {
      weeklyChoresCompleted += 1;
    }
  }

  let heldDb = 0;
  for (const red of Object.values(data.redemptions)) {
    if (red.kidId === kidId && red.status === 'pending') {
      heldDb += Math.max(0, Math.round(Number(red.costDb) || 0));
    }
  }
  for (const req of Object.values(data.requests)) {
    if (req.type === 'transfer' && req.fromKidId === kidId && req.status === 'pending') {
      heldDb += Math.max(0, Math.round(Number(req.amountDb) || 0));
    }
  }

  return {
    ledgerDb,
    heldDb,
    availableDb: ledgerDb - heldDb,
    lifetimeEarnedDb,
    lifetimeSpentDb,
    weeklyEarnedDb,
    weeklySpentDb,
    weeklyChoresCompleted,
    totalChoresCompleted,
    outstandingIouDb: Math.max(0, iouAdvanceDb - iouRepayDb)
  };
}

export function getRewardUsedCount(data: RoomData, rewardId: string): number {
  let count = 0;
  for (const red of Object.values(data.redemptions)) {
    if (red.rewardId === rewardId && red.status !== 'declined') {
      count += 1;
    }
  }
  return count;
}

export function checkRewardEligibility(
  data: RoomData,
  kidId: string,
  reward: RewardItem,
  nowMs = Date.now()
): RewardEligibility {
  const balances = computeKidBalances(data, kidId, nowMs, data.settings.timeZone);
  const cost = Math.max(1, Math.round(reward.costDb || 1));
  const missingDb = Math.max(0, cost - balances.availableDb);

  if (!reward.active) {
    return { eligible: false, reason: 'Currently unavailable', missingDb };
  }

  if (reward.allowedKidIds && reward.allowedKidIds.length > 0 && !reward.allowedKidIds.includes(kidId)) {
    return { eligible: false, reason: 'Not assigned to you', missingDb };
  }

  let remainingStock: number | undefined;
  if (typeof reward.maxStock === 'number' && reward.maxStock > 0) {
    const used = getRewardUsedCount(data, reward.id);
    remainingStock = Math.max(0, reward.maxStock - used);
    if (remainingStock === 0) {
      return { eligible: false, reason: 'Out of stock', missingDb, remainingStock };
    }
  }

  if (typeof reward.cooldownDays === 'number' && reward.cooldownDays > 0) {
    const cooldownMs = reward.cooldownDays * 86_400_000;
    let latestMs = 0;
    for (const red of Object.values(data.redemptions)) {
      if (red.rewardId === reward.id && red.kidId === kidId && red.status !== 'declined') {
        if (red.createdAt > latestMs) latestMs = red.createdAt;
      }
    }
    if (latestMs > 0 && nowMs < latestMs + cooldownMs) {
      const cooldownEndsAt = latestMs + cooldownMs;
      return {
        eligible: false,
        reason: 'On cooldown',
        missingDb,
        cooldownEndsAt,
        remainingStock
      };
    }
  }

  if (balances.availableDb < cost) {
    return {
      eligible: false,
      reason: `Need ${missingDb} more DB`,
      missingDb,
      remainingStock
    };
  }

  return { eligible: true, missingDb: 0, remainingStock };
}
