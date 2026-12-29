import type {
  ActorInfo,
  KidRequestType,
  LedgerEntry,
  LedgerEntryType,
  RewardItem,
  RoomData
} from '../../types/dadbucks';
import { checkRewardEligibility, computeKidBalances } from '../balances';
import { evaluateNewBadges } from '../gamification';
import { generateId, normalizeRoomData } from '../normalize';
import type { MutationPlan } from './types';

export function buildUpsertRewardMutation(
  currentData: RoomData,
  reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number },
  nowMs = Date.now()
): MutationPlan<string> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const id = reward.id || generateId('rew');
  const payload: RewardItem = {
    ...reward,
    id,
    costDb: Math.max(1, Math.round(reward.costDb)),
    createdAt: reward.createdAt ?? nextData.rewards[id]?.createdAt ?? nowMs
  };
  nextData.rewards[id] = payload;
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/rewards/${id}`]: payload
    },
    result: id
  };
}

export function buildDeleteRewardMutation(
  currentData: RoomData,
  rewardId: string,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  delete nextData.rewards[rewardId];
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/rewards/${rewardId}`]: null
    },
    result: undefined
  };
}

export function buildRequestRedemptionMutation(
  currentData: RoomData,
  rewardId: string,
  kidId: string,
  kidNote?: string,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const reward = nextData.rewards[rewardId];
  if (!reward) throw new Error('Reward not found.');
  const elig = checkRewardEligibility(nextData, kidId, reward, nowMs);
  if (!elig.eligible) throw new Error(elig.reason || 'Cannot redeem right now.');

  const reqId = generateId('red');
  const kidName = nextData.kids[kidId]?.name ?? 'Kid';
  const redemption = {
    id: reqId,
    rewardId,
    rewardTitle: reward.title,
    rewardIcon: reward.icon,
    category: reward.category,
    kidId,
    costDb: reward.costDb,
    kidNote: kidNote?.trim() || undefined,
    status: 'pending' as const,
    createdAt: nowMs
  };
  nextData.redemptions[reqId] = redemption;

  return {
    nextData,
    rtdbUpdates: {
      [`data/redemptions/${reqId}`]: redemption
    },
    alert: {
      type: 'redemption_requested',
      targetRole: 'parent',
      kidId,
      title: `${kidName} wants ${reward.title}`,
      body: `${reward.costDb} DB reserved pending approval.`
    },
    result: undefined
  };
}

export function buildCancelPendingRedemptionMutation(
  currentData: RoomData,
  redemptionId: string,
  kidId: string
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const red = nextData.redemptions[redemptionId];
  if (!red) throw new Error('Reward request not found.');
  if (red.kidId !== kidId) throw new Error('You can only cancel your own request.');
  if (red.status !== 'pending') {
    throw new Error('This reward request has already been reviewed by a parent.');
  }
  delete nextData.redemptions[redemptionId];
  return {
    nextData,
    rtdbUpdates: {
      [`data/redemptions/${redemptionId}`]: null
    },
    result: undefined
  };
}

export function buildCancelPendingKidRequestMutation(
  currentData: RoomData,
  requestId: string,
  kidId: string
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const req = nextData.requests[requestId];
  if (!req) throw new Error('Request not found.');
  if (req.fromKidId !== kidId) throw new Error('You can only cancel your own request.');
  if (req.status !== 'pending') {
    throw new Error('This request has already been reviewed by a parent.');
  }
  delete nextData.requests[requestId];
  return {
    nextData,
    rtdbUpdates: {
      [`data/requests/${requestId}`]: null
    },
    result: undefined
  };
}

export function buildResolveRedemptionMutation(
  currentData: RoomData,
  redemptionId: string,
  action: 'approve' | 'fulfill' | 'decline',
  parentNote?: string,
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const red = nextData.redemptions[redemptionId];
  if (!red) throw new Error('Redemption not found.');

  if (action === 'decline') {
    const declined = {
      ...red,
      status: 'declined' as const,
      parentNote: parentNote?.trim() || undefined,
      resolvedAt: nowMs,
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    nextData.redemptions[redemptionId] = declined;
    return {
      nextData,
      rtdbUpdates: {
        updatedAt: nowMs,
        [`data/redemptions/${redemptionId}`]: declined
      },
      alert: {
        type: 'redemption_declined',
        targetRole: 'kid',
        kidId: red.kidId,
        title: `Refunded: ${red.rewardTitle}`,
        body: parentNote?.trim() || `${red.costDb} DB returned to your wallet.`
      },
      result: undefined
    };
  }

  const alreadyDebited = red.status === 'approved' || red.status === 'fulfilled';
  const resolved = {
    ...red,
    status: action === 'fulfill' ? ('fulfilled' as const) : ('approved' as const),
    parentNote: parentNote?.trim() || red.parentNote,
    resolvedAt: red.resolvedAt ?? nowMs,
    fulfilledAt: action === 'fulfill' ? nowMs : red.fulfilledAt,
    actorUid: actor?.uid ?? red.actorUid,
    actorLabel: actor?.label ?? red.actorLabel
  };
  nextData.redemptions[redemptionId] = resolved;

  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: nowMs,
    [`data/redemptions/${redemptionId}`]: resolved
  };

  if (!alreadyDebited) {
    const txId = generateId('tx');
    const entry: LedgerEntry = {
      id: txId,
      kidId: red.kidId,
      type: 'redemption',
      amountDb: red.costDb,
      note: red.rewardTitle,
      relatedId: redemptionId,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    nextData.ledger[txId] = entry;
    rtdbUpdates[`data/ledger/${txId}`] = entry;
  }

  const kid = nextData.kids[red.kidId];
  if (kid) {
    const badges = evaluateNewBadges(nextData, kid.id, {
      redeemedFamilyReward: red.category === 'outings' || red.category === 'treats',
      nowMs
    });
    for (const b of badges) {
      kid.badges[b] = nowMs;
      rtdbUpdates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
    }
  }

  return {
    nextData,
    rtdbUpdates,
    alert: {
      type: action === 'fulfill' ? 'redemption_fulfilled' : 'redemption_approved',
      targetRole: 'kid',
      kidId: red.kidId,
      title: action === 'fulfill' ? `Enjoy: ${red.rewardTitle}!` : `Approved: ${red.rewardTitle}`,
      body: parentNote?.trim() || `${red.costDb} DB redeemed.`,
      celebrate: true
    },
    result: undefined
  };
}

export function buildAddManualLedgerEntryMutation(
  currentData: RoomData,
  input: {
    kidId: string;
    type: Extract<LedgerEntryType, 'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'>;
    amountDb: number;
    note: string;
  },
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const amount = Math.max(1, Math.round(input.amountDb));
  const isDebit =
    input.type === 'fine' || input.type === 'custom_spend' || input.type === 'iou_repay';
  if (isDebit && !nextData.settings.allowNegativeBalance) {
    const bal = computeKidBalances(nextData, input.kidId, nowMs, nextData.settings.timeZone);
    if (bal.availableDb - amount < 0) {
      throw new Error('This would drop the balance below 0 DB.');
    }
  }
  const labelMap = {
    bonus: 'Bonus',
    gift: 'Gift',
    fine: 'Deduction',
    custom_spend: 'Spend',
    iou_repay: 'IOU Repayment'
  };
  const txId = generateId('tx');
  const entry: LedgerEntry = {
    id: txId,
    kidId: input.kidId,
    type: input.type,
    amountDb: amount,
    note: input.note.trim() || labelMap[input.type],
    createdAt: nowMs,
    createdBy: 'parent',
    actorUid: actor?.uid,
    actorLabel: actor?.label
  };
  nextData.ledger[txId] = entry;

  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: nowMs,
    [`data/ledger/${txId}`]: entry
  };

  const kid = nextData.kids[input.kidId];
  if (kid && !isDebit) {
    const newBadges = evaluateNewBadges(nextData, input.kidId, { nowMs });
    for (const b of newBadges) {
      kid.badges[b] = nowMs;
      rtdbUpdates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
    }
  }

  return {
    nextData,
    rtdbUpdates,
    alert: {
      type: isDebit ? 'fine' : 'bonus',
      targetRole: 'kid',
      kidId: input.kidId,
      title: `${isDebit ? '−' : '+'}${amount} DB`,
      body: entry.note,
      celebrate: !isDebit
    },
    result: undefined
  };
}

export function buildEditLedgerEntryMutation(
  currentData: RoomData,
  entryId: string,
  patch: Partial<Pick<LedgerEntry, 'type' | 'amountDb' | 'note'>>,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const entry = nextData.ledger[entryId];
  const rtdbUpdates: Record<string, unknown> = { updatedAt: nowMs };
  if (patch.type !== undefined) {
    if (entry) entry.type = patch.type;
    rtdbUpdates[`data/ledger/${entryId}/type`] = patch.type;
  }
  if (patch.amountDb !== undefined) {
    const cleanAmt = Math.max(1, Math.round(patch.amountDb));
    if (entry) entry.amountDb = cleanAmt;
    rtdbUpdates[`data/ledger/${entryId}/amountDb`] = cleanAmt;
  }
  if (patch.note !== undefined) {
    const cleanNote = patch.note.trim();
    if (entry) entry.note = cleanNote;
    rtdbUpdates[`data/ledger/${entryId}/note`] = cleanNote;
  }
  return { nextData, rtdbUpdates, result: undefined };
}

export function buildDeleteLedgerEntryMutation(
  currentData: RoomData,
  entryId: string,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  delete nextData.ledger[entryId];
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/ledger/${entryId}`]: null
    },
    result: undefined
  };
}

export function buildCreateKidRequestMutation(
  currentData: RoomData,
  input: {
    type: KidRequestType;
    fromKidId: string;
    toKidId?: string;
    amountDb: number;
    note: string;
  },
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const amount = Math.max(1, Math.round(input.amountDb));
  if (input.type === 'transfer') {
    if (!input.toKidId || input.toKidId === input.fromKidId) {
      throw new Error('Choose a sibling to send Dadbucks to.');
    }
    const bal = computeKidBalances(nextData, input.fromKidId, nowMs, nextData.settings.timeZone);
    if (bal.availableDb < amount) {
      throw new Error(`Not enough available DB (${bal.availableDb} DB available).`);
    }
  } else if (input.type === 'iou') {
    if (!nextData.settings.enableIouRequests) {
      throw new Error('IOU requests are currently turned off.');
    }
    const maxIou = Math.max(0, Math.round(nextData.settings.maxIouDebtDb ?? 25));
    const bal = computeKidBalances(nextData, input.fromKidId, nowMs, nextData.settings.timeZone);
    const pendingIouDb = Object.values(nextData.requests)
      .filter((r) => r.type === 'iou' && r.fromKidId === input.fromKidId && r.status === 'pending')
      .reduce((sum, r) => sum + Math.max(0, Math.round(r.amountDb || 0)), 0);
    const projected = bal.outstandingIouDb + pendingIouDb + amount;
    if (projected > maxIou) {
      const remaining = Math.max(0, maxIou - (bal.outstandingIouDb + pendingIouDb));
      throw new Error(
        `IOU limit is ${maxIou} DB (current + pending: ${bal.outstandingIouDb + pendingIouDb} DB). You can request up to ${remaining} DB more.`
      );
    }
  }
  const reqId = generateId('req');
  const fromName = nextData.kids[input.fromKidId]?.name ?? 'Kid';
  const toName = input.toKidId ? nextData.kids[input.toKidId]?.name ?? 'Sibling' : '';
  const req = {
    id: reqId,
    type: input.type,
    fromKidId: input.fromKidId,
    toKidId: input.toKidId,
    amountDb: amount,
    note: input.note.trim() || (input.type === 'transfer' ? `To ${toName}` : 'IOU Request'),
    status: 'pending' as const,
    createdAt: nowMs
  };
  nextData.requests[reqId] = req;

  return {
    nextData,
    rtdbUpdates: {
      [`data/requests/${reqId}`]: req
    },
    alert: {
      type: 'request_created',
      targetRole: 'parent',
      kidId: input.fromKidId,
      title:
        input.type === 'transfer'
          ? `${fromName} wants to send ${amount} DB to ${toName}`
          : `${fromName} asked for a ${amount} DB IOU`,
      body: input.note.trim() || 'Waiting for approval.'
    },
    result: undefined
  };
}

export function buildResolveKidRequestMutation(
  currentData: RoomData,
  requestId: string,
  action: 'approve' | 'decline',
  parentNote?: string,
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const req = nextData.requests[requestId];
  if (!req) throw new Error('Request not found.');
  if (req.status !== 'pending') {
    throw new Error('This request has already been resolved.');
  }

  if (action === 'decline') {
    const declined = {
      ...req,
      status: 'declined' as const,
      parentNote: parentNote?.trim() || undefined,
      resolvedAt: nowMs,
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    nextData.requests[requestId] = declined;
    return {
      nextData,
      rtdbUpdates: {
        updatedAt: nowMs,
        [`data/requests/${requestId}`]: declined
      },
      alert: {
        type: 'request_declined',
        targetRole: 'kid',
        kidId: req.fromKidId,
        title: req.type === 'transfer' ? 'Transfer declined' : 'IOU declined',
        body: parentNote?.trim() || 'No Dadbucks changed.'
      },
      result: undefined
    };
  }

  if (req.type === 'transfer') {
    if (!req.toKidId || !nextData.kids[req.toKidId]) {
      throw new Error('Recipient sibling profile not found.');
    }
    if (!nextData.settings.allowNegativeBalance) {
      const bal = computeKidBalances(nextData, req.fromKidId, nowMs, nextData.settings.timeZone);
      if (bal.availableDb < 0 || bal.ledgerDb - req.amountDb < 0) {
        throw new Error('Sender no longer has enough available Dadbucks for this transfer.');
      }
    }
  }

  const approved = {
    ...req,
    status: 'approved' as const,
    parentNote: parentNote?.trim() || undefined,
    resolvedAt: nowMs,
    actorUid: actor?.uid,
    actorLabel: actor?.label
  };
  nextData.requests[requestId] = approved;

  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: nowMs,
    [`data/requests/${requestId}`]: approved
  };

  if (req.type === 'transfer' && req.toKidId) {
    const outId = generateId('tx');
    const inId = generateId('tx');
    const toName = nextData.kids[req.toKidId]?.name ?? 'Sibling';
    const fromName = nextData.kids[req.fromKidId]?.name ?? 'Sibling';
    const outEntry: LedgerEntry = {
      id: outId,
      kidId: req.fromKidId,
      type: 'transfer_out',
      amountDb: req.amountDb,
      note: `Sent to ${toName}: ${req.note}`,
      relatedId: requestId,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    const inEntry: LedgerEntry = {
      id: inId,
      kidId: req.toKidId,
      type: 'transfer_in',
      amountDb: req.amountDb,
      note: `From ${fromName}: ${req.note}`,
      relatedId: requestId,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    nextData.ledger[outId] = outEntry;
    nextData.ledger[inId] = inEntry;
    rtdbUpdates[`data/ledger/${outId}`] = outEntry;
    rtdbUpdates[`data/ledger/${inId}`] = inEntry;

    const fromKid = nextData.kids[req.fromKidId];
    if (fromKid) {
      const badges = evaluateNewBadges(nextData, req.fromKidId, { sentTransfer: true, nowMs });
      for (const b of badges) {
        fromKid.badges[b] = nowMs;
        rtdbUpdates[`data/kids/${fromKid.id}/badges/${b}`] = nowMs;
      }
    }
  } else if (req.type === 'iou') {
    const advId = generateId('tx');
    const advEntry: LedgerEntry = {
      id: advId,
      kidId: req.fromKidId,
      type: 'iou_advance',
      amountDb: req.amountDb,
      note: `IOU Advance: ${req.note}`,
      relatedId: requestId,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    nextData.ledger[advId] = advEntry;
    rtdbUpdates[`data/ledger/${advId}`] = advEntry;
  }

  return {
    nextData,
    rtdbUpdates,
    alert: {
      type: 'request_approved',
      targetRole: 'kid',
      kidId: req.fromKidId,
      title:
        req.type === 'transfer'
          ? `Transfer sent: ${req.amountDb} DB`
          : `IOU approved: +${req.amountDb} DB`,
      body: req.note,
      celebrate: req.type === 'iou'
    },
    result: undefined
  };
}
