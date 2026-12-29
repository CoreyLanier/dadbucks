import type {
  ActorInfo,
  Chore,
  ChoreClaim,
  LedgerEntry,
  RoomData
} from '../../types/dadbucks';
import {
  evaluateDeadline,
  getChoreClaimId,
  getChorePeriodKey,
  getRoomDateKey
} from '../chores';
import {
  computeKidStreakWithClaims,
  evaluateNewBadges,
  getEffectivePausedDates
} from '../gamification';
import { generateId, normalizeChecklist, normalizeRoomData } from '../normalize';
import {
  applyStreakToKid,
  formatShieldNote,
  type MutationPlan,
  type PhotoProofPayload,
  type SubmitChoreResult
} from './types';

export function buildUpsertChoreMutation(
  currentData: RoomData,
  chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number },
  nowMs = Date.now()
): MutationPlan<string> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const id = chore.id || generateId('chore');
  const rawValue = Number(chore.valueDb);
  const payload: Chore = {
    ...chore,
    id,
    checklist: normalizeChecklist(chore.checklist),
    valueDb: Number.isFinite(rawValue) ? Math.max(0, Math.round(rawValue)) : 0,
    onTimeBonusDb: Math.max(0, Math.round(chore.onTimeBonusDb ?? 0)),
    latePenaltyDb: Math.max(0, Math.round(chore.latePenaltyDb ?? 0)),
    createdAt: chore.createdAt ?? nextData.chores[id]?.createdAt ?? nowMs
  };
  nextData.chores[id] = payload;
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/chores/${id}`]: payload
    },
    result: id
  };
}

export function buildArchiveChoreMutation(
  currentData: RoomData,
  choreId: string,
  archived: boolean,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  if (nextData.chores[choreId]) nextData.chores[choreId].archived = archived;
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/chores/${choreId}/archived`]: archived
    },
    result: undefined
  };
}

export function buildDeleteChoreMutation(
  currentData: RoomData,
  choreId: string,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  delete nextData.chores[choreId];
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/chores/${choreId}`]: null
    },
    result: undefined
  };
}

export function buildClaimBountyMutation(
  currentData: RoomData,
  choreId: string,
  kidId: string,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const chore = nextData.chores[choreId];
  if (!chore || chore.assignmentType !== 'bounty') {
    throw new Error('Bounty not found.');
  }
  const periodKey = getChorePeriodKey(chore, nowMs, nextData.settings.timeZone);
  const claimId = getChoreClaimId(chore, periodKey, kidId);
  const existing = nextData.choreClaims[claimId];
  if (existing && existing.status !== 'rejected' && existing.kidId !== kidId) {
    throw new Error('This bounty was already claimed by a sibling.');
  }
  const kidName = nextData.kids[kidId]?.name ?? 'Kid';
  const claim: ChoreClaim = {
    id: claimId,
    choreId,
    periodKey,
    kidId,
    status: 'claimed',
    claimedAt: nowMs
  };
  nextData.choreClaims[claimId] = claim;
  return {
    nextData,
    rtdbUpdates: {
      [`data/choreClaims/${claimId}`]: claim
    },
    alert: {
      type: 'bounty_claimed',
      targetRole: 'parent',
      kidId,
      title: `${kidName} claimed ${chore.title}`,
      body: `${chore.valueDb} DB bounty is in progress.`
    },
    result: undefined
  };
}

export function buildSubmitChoreMutation(
  currentData: RoomData,
  choreId: string,
  kidId: string,
  kidNote?: string,
  completedSteps?: boolean[],
  nowMs = Date.now(),
  photoProof?: PhotoProofPayload
): MutationPlan<SubmitChoreResult> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const tz = nextData.settings.timeZone;
  const chore = nextData.chores[choreId];
  if (!chore) throw new Error('Chore not found.');

  const periodKey = getChorePeriodKey(chore, nowMs, tz);
  const claimId = getChoreClaimId(chore, periodKey, kidId);
  const deadline = evaluateDeadline(chore, nowMs, tz);
  if (deadline.status === 'expired' && !nextData.settings.streakPauseActive) {
    throw new Error('This hard-deadline chore has expired.');
  }

  const sanitizedSteps =
    chore.checklist && chore.checklist.length > 0 && Array.isArray(completedSteps)
      ? chore.checklist.map((_, i) => Boolean(completedSteps[i]))
      : undefined;

  const kidName = nextData.kids[kidId]?.name ?? 'Kid';
  const wasOnTime =
    deadline.hasDeadline && (deadline.status === 'upcoming' || deadline.status === 'due_soon');

  if (chore.autoApprove) {
    const awardedDb =
      deadline.status === 'expired' && nextData.settings.streakPauseActive
        ? chore.valueDb
        : deadline.effectiveValueDb;
    const approvedClaim: ChoreClaim = {
      id: claimId,
      choreId,
      periodKey,
      kidId,
      status: 'approved',
      kidNote: kidNote?.trim() || undefined,
      completedSteps: sanitizedSteps,
      photoUrl: photoProof?.photoUrl,
      photoStoragePath: photoProof?.photoStoragePath,
      photoExpiresAt: photoProof?.photoExpiresAt,
      submittedAt: nowMs,
      resolvedAt: nowMs,
      awardedDb,
      wasOnTime
    };
    nextData.choreClaims[claimId] = approvedClaim;

    const rtdbUpdates: Record<string, unknown> = {
      [`data/choreClaims/${claimId}`]: approvedClaim
    };

    if (awardedDb > 0) {
      const txId = generateId('tx');
      const entry: LedgerEntry = {
        id: txId,
        kidId,
        type: 'chore_earned',
        amountDb: awardedDb,
        note: chore.title,
        relatedId: claimId,
        createdAt: nowMs,
        createdBy: 'auto'
      };
      nextData.ledger[txId] = entry;
      rtdbUpdates[`data/ledger/${txId}`] = entry;
    }

    const kid = nextData.kids[kidId];
    let newBadges: string[] = [];
    let shieldUsed = false;
    let shieldEarned = false;
    let shieldNote = '';
    if (kid) {
      const todayKey = getRoomDateKey(nowMs, tz);
      const pausedDates = getEffectivePausedDates(nextData.settings, todayKey);
      const streak = computeKidStreakWithClaims(kid, nextData.choreClaims, tz, todayKey, {
        pausedDates
      });
      applyStreakToKid(kid, streak, rtdbUpdates);
      shieldUsed = Boolean(streak.shieldUsedDates && streak.shieldUsedDates.length > 0);
      shieldEarned = Boolean(streak.shieldEarned);
      shieldNote = formatShieldNote(streak);

      const wasChecklistComplete = Boolean(
        sanitizedSteps && sanitizedSteps.length > 0 && sanitizedSteps.every(Boolean)
      );
      const wasGraduatedHabit = awardedDb === 0 && chore.valueDb === 0;

      newBadges = evaluateNewBadges(nextData, kid.id, {
        wasOnTime,
        wasBounty: chore.assignmentType === 'bounty',
        wasChecklistComplete,
        wasGraduatedHabit,
        shieldEarned,
        streakOverride: streak.streakCurrent,
        nowMs
      });
      for (const b of newBadges) {
        kid.badges[b] = nowMs;
        rtdbUpdates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
      }
    }

    return {
      nextData,
      rtdbUpdates,
      alert: {
        type: 'chore_approved',
        targetRole: 'kid',
        kidId,
        title: awardedDb > 0 ? `Auto-approved: +${awardedDb} DB!` : 'Habit complete! ✓',
        body: shieldNote ? `${chore.title} · ${shieldNote}` : chore.title,
        celebrate: true
      },
      result: { autoApproved: true, awardedDb, newBadges, shieldUsed, shieldEarned }
    };
  }

  const pendingClaim: ChoreClaim = {
    id: claimId,
    choreId,
    periodKey,
    kidId,
    status: 'pending_approval',
    kidNote: kidNote?.trim() || undefined,
    completedSteps: sanitizedSteps,
    photoUrl: photoProof?.photoUrl,
    photoStoragePath: photoProof?.photoStoragePath,
    photoExpiresAt: photoProof?.photoExpiresAt,
    claimedAt: nextData.choreClaims[claimId]?.claimedAt ?? nowMs,
    submittedAt: nowMs,
    wasOnTime
  };
  nextData.choreClaims[claimId] = pendingClaim;

  return {
    nextData,
    rtdbUpdates: {
      [`data/choreClaims/${claimId}`]: pendingClaim
    },
    alert: {
      type: 'chore_submitted',
      targetRole: 'parent',
      kidId,
      title: `${kidName} finished ${chore.title}`,
      body: kidNote?.trim() || 'Waiting for approval.'
    },
    result: { autoApproved: false, newBadges: [] }
  };
}

export function buildResolveChoreClaimMutation(
  currentData: RoomData,
  claimId: string,
  action: 'approve' | 'reject',
  options?: { awardedDb?: number; feedback?: string },
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<{ newBadges: string[] }> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const claim = nextData.choreClaims[claimId];
  if (!claim) throw new Error('Claim not found.');
  const chore = nextData.chores[claim.choreId];
  const title = chore?.title ?? 'Chore';
  const tz = nextData.settings.timeZone;
  const actorUid = actor?.uid;
  const actorLabel = actor?.label;

  if (action === 'reject') {
    const rejected: ChoreClaim = {
      ...claim,
      status: 'rejected',
      parentFeedback: options?.feedback?.trim() || 'Please double-check and try again.',
      resolvedAt: nowMs,
      actorUid,
      actorLabel
    };
    nextData.choreClaims[claimId] = rejected;
    return {
      nextData,
      rtdbUpdates: {
        updatedAt: nowMs,
        [`data/choreClaims/${claimId}`]: rejected
      },
      alert: {
        type: 'chore_rejected',
        targetRole: 'kid',
        kidId: claim.kidId,
        title: `Redo requested: ${title}`,
        body: options?.feedback?.trim() || 'Check feedback and resubmit.'
      },
      result: { newBadges: [] }
    };
  }

  const fallbackAward = chore
    ? evaluateDeadline(chore, claim.submittedAt ?? nowMs, tz).effectiveValueDb
    : 1;
  const awardedDb = Math.max(0, Math.round(options?.awardedDb ?? fallbackAward));
  const approvedClaim: ChoreClaim = {
    ...claim,
    status: 'approved',
    parentFeedback: options?.feedback?.trim() || undefined,
    resolvedAt: nowMs,
    awardedDb,
    actorUid,
    actorLabel
  };
  nextData.choreClaims[claimId] = approvedClaim;

  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: nowMs,
    [`data/choreClaims/${claimId}`]: approvedClaim
  };

  if (awardedDb > 0) {
    const txId = generateId('tx');
    const entry: LedgerEntry = {
      id: txId,
      kidId: claim.kidId,
      type: 'chore_earned',
      amountDb: awardedDb,
      note: title,
      relatedId: claimId,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid,
      actorLabel
    };
    nextData.ledger[txId] = entry;
    rtdbUpdates[`data/ledger/${txId}`] = entry;
  }

  const kid = nextData.kids[claim.kidId];
  let newBadges: string[] = [];
  let shieldNote = '';
  if (kid) {
    const claimDateKey = getRoomDateKey(claim.submittedAt ?? nowMs, tz);
    const todayKey = getRoomDateKey(nowMs, tz);
    const pausedDates = getEffectivePausedDates(
      nextData.settings,
      claimDateKey > todayKey ? claimDateKey : todayKey
    );
    const streak = computeKidStreakWithClaims(kid, nextData.choreClaims, tz, claimDateKey, {
      pausedDates
    });
    applyStreakToKid(kid, streak, rtdbUpdates);
    shieldNote = formatShieldNote(streak);

    const wasChecklistComplete = Boolean(
      claim.completedSteps && claim.completedSteps.length > 0 && claim.completedSteps.every(Boolean)
    );
    const wasGraduatedHabit = awardedDb === 0 && chore?.valueDb === 0;

    newBadges = evaluateNewBadges(nextData, kid.id, {
      wasOnTime: claim.wasOnTime,
      wasBounty: chore?.assignmentType === 'bounty',
      wasChecklistComplete,
      wasGraduatedHabit,
      shieldEarned: Boolean(streak.shieldEarned),
      streakOverride: streak.streakCurrent,
      nowMs
    });
    for (const b of newBadges) {
      kid.badges[b] = nowMs;
      rtdbUpdates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
    }
  }

  return {
    nextData,
    rtdbUpdates,
    alert: {
      type: 'chore_approved',
      targetRole: 'kid',
      kidId: claim.kidId,
      title: awardedDb > 0 ? `Approved! +${awardedDb} DB` : 'Approved! Habit complete ✓',
      body: shieldNote ? `${title} · ${shieldNote}` : title,
      celebrate: true
    },
    result: { newBadges }
  };
}

export function buildBatchApproveClaimsMutation(
  currentData: RoomData,
  claimIds: string[],
  actor?: ActorInfo,
  nowMs = Date.now()
): MutationPlan<{ approvedCount: number; totalDb: number; newBadgesCount: number }> {
  let working = normalizeRoomData(structuredClone(currentData));
  const mergedUpdates: Record<string, unknown> = { updatedAt: nowMs };
  let approvedCount = 0;
  let totalDb = 0;
  let newBadgesCount = 0;

  for (const claimId of claimIds) {
    const existing = working.choreClaims[claimId];
    if (!existing || existing.status !== 'pending_approval') continue;
    const plan = buildResolveChoreClaimMutation(
      working,
      claimId,
      'approve',
      undefined,
      nowMs,
      actor
    );
    working = plan.nextData;
    Object.assign(mergedUpdates, plan.rtdbUpdates);
    approvedCount += 1;
    totalDb += working.choreClaims[claimId]?.awardedDb ?? 0;
    newBadgesCount += plan.result.newBadges.length;
  }

  if (approvedCount === 0) {
    return {
      nextData: working,
      rtdbUpdates: {},
      result: { approvedCount: 0, totalDb: 0, newBadgesCount: 0 }
    };
  }

  return {
    nextData: working,
    rtdbUpdates: mergedUpdates,
    alert: {
      type: 'chore_approved',
      targetRole: 'all',
      title: `Batch approved ${approvedCount} ${approvedCount === 1 ? 'chore' : 'chores'}!`,
      body:
        totalDb > 0
          ? `+${totalDb} DB awarded${actor?.label ? ` by ${actor.label}` : ''}.`
          : `Family habits recorded${actor?.label ? ` by ${actor.label}` : ''}.`,
      celebrate: true
    },
    result: { approvedCount, totalDb, newBadgesCount }
  };
}

export function buildUndoPendingChoreClaimMutation(
  currentData: RoomData,
  claimId: string,
  kidId: string
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const claim = nextData.choreClaims[claimId];
  if (!claim) throw new Error('Submission not found.');
  if (claim.kidId !== kidId) throw new Error('You can only undo your own submission.');
  if (claim.status !== 'pending_approval') {
    throw new Error('This chore has already been reviewed by a parent.');
  }
  delete nextData.choreClaims[claimId];
  return {
    nextData,
    rtdbUpdates: {
      [`data/choreClaims/${claimId}`]: null
    },
    result: undefined
  };
}

export function buildParentDirectCompleteChoreMutation(
  currentData: RoomData,
  choreId: string,
  kidId: string,
  awardedDb?: number,
  note?: string,
  nowMs = Date.now(),
  actor?: ActorInfo
): MutationPlan<{ newBadges: string[] }> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const chore = nextData.chores[choreId];
  if (!chore) throw new Error('Chore not found.');
  const tz = nextData.settings.timeZone;
  const periodKey = getChorePeriodKey(chore, nowMs, tz);
  const claimId = getChoreClaimId(chore, periodKey, kidId);
  const deadline = evaluateDeadline(chore, nowMs, tz);
  const amount = Math.max(
    0,
    Math.round(
      awardedDb ?? (deadline.status === 'expired' ? chore.valueDb : deadline.effectiveValueDb)
    )
  );
  const wasOnTime =
    deadline.hasDeadline && (deadline.status === 'upcoming' || deadline.status === 'due_soon');

  const approvedClaim: ChoreClaim = {
    id: claimId,
    choreId,
    periodKey,
    kidId,
    status: 'approved',
    parentFeedback: note?.trim() || undefined,
    submittedAt: nowMs,
    resolvedAt: nowMs,
    awardedDb: amount,
    wasOnTime,
    actorUid: actor?.uid,
    actorLabel: actor?.label
  };
  nextData.choreClaims[claimId] = approvedClaim;

  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: nowMs,
    [`data/choreClaims/${claimId}`]: approvedClaim
  };

  if (amount > 0) {
    const txId = generateId('tx');
    const entry: LedgerEntry = {
      id: txId,
      kidId,
      type: 'chore_earned',
      amountDb: amount,
      note: note?.trim() ? `${chore.title} — ${note.trim()}` : chore.title,
      relatedId: claimId,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid: actor?.uid,
      actorLabel: actor?.label
    };
    nextData.ledger[txId] = entry;
    rtdbUpdates[`data/ledger/${txId}`] = entry;
  }

  const kid = nextData.kids[kidId];
  let newBadges: string[] = [];
  if (kid) {
    const todayKey = getRoomDateKey(nowMs, tz);
    const pausedDates = getEffectivePausedDates(nextData.settings, todayKey);
    const streak = computeKidStreakWithClaims(kid, nextData.choreClaims, tz, todayKey, {
      pausedDates
    });
    applyStreakToKid(kid, streak, rtdbUpdates);

    newBadges = evaluateNewBadges(nextData, kid.id, {
      wasOnTime,
      wasBounty: chore.assignmentType === 'bounty',
      wasGraduatedHabit: amount === 0 && chore.valueDb === 0,
      shieldEarned: Boolean(streak.shieldEarned),
      streakOverride: streak.streakCurrent,
      nowMs
    });
    for (const b of newBadges) {
      kid.badges[b] = nowMs;
      rtdbUpdates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
    }
  }

  return {
    nextData,
    rtdbUpdates,
    alert: {
      type: 'chore_approved',
      targetRole: 'kid',
      kidId,
      title: amount > 0 ? `Chore credited: +${amount} DB!` : 'Habit credited! ✓',
      body: chore.title,
      celebrate: true
    },
    result: { newBadges }
  };
}
