import type {
  ActorInfo,
  AlertEvent,
  AvatarFrameId,
  BanknoteThemeId,
  Chore,
  ChoreClaim,
  CustomGoal,
  FamilyQuest,
  FamilyQuestMetric,
  KidProfile,
  KidRequestType,
  KidUiMode,
  LedgerEntry,
  LedgerEntryType,
  MysteryBounty,
  RewardItem,
  RoomData,
  RoomSettings
} from '../types/dadbucks';
import { checkRewardEligibility, computeKidBalances } from './balances';
import {
  evaluateDeadline,
  getChoreClaimId,
  getChorePeriodKey,
  getRoomDateKey,
  getRoomWeekKey
} from './chores';
import { computeGoalMatchBreakdown, MAX_PARENT_MATCH_PCT } from './economy';
import {
  computeKidStreakWithClaims,
  evaluateFamilyQuestProgress,
  evaluateNewBadges,
  getEffectivePausedDates,
  type StreakUpdate
} from './gamification';
import { getKidCosmeticUnlocks } from './rituals';
import { generateId, normalizeChecklist, normalizeRoomData } from './normalize';

/**
 * Pure domain mutation plan shared by BOTH FirebaseRoomAdapter and LocalDemoAdapter.
 * - `nextData` is the full next normalized RoomData (for local/demo state).
 * - `rtdbUpdates` is the sparse multi-path patch under `rooms/$roomId` (for Firebase RTDB).
 *   IMPORTANT: Kid-initiated mutations MUST NOT include root `updatedAt` because RTDB rules
 *   restrict `updatedAt` writes to verified parent accounts.
 */
export interface MutationPlan<TResult = void> {
  nextData: RoomData;
  rtdbUpdates: Record<string, unknown>;
  alert?: Omit<AlertEvent, 'id' | 'createdAt'>;
  result: TResult;
}

function applyStreakToKid(
  kid: KidProfile,
  streak: StreakUpdate,
  rtdbUpdates: Record<string, unknown>
): void {
  kid.streakCurrent = streak.streakCurrent;
  kid.streakBest = streak.streakBest;
  kid.lastChoreDate = streak.lastChoreDate;
  rtdbUpdates[`data/kids/${kid.id}/streakCurrent`] = streak.streakCurrent;
  rtdbUpdates[`data/kids/${kid.id}/streakBest`] = streak.streakBest;
  rtdbUpdates[`data/kids/${kid.id}/lastChoreDate`] = streak.lastChoreDate;

  if (streak.streakShields !== undefined) {
    kid.streakShields = streak.streakShields;
    rtdbUpdates[`data/kids/${kid.id}/streakShields`] = streak.streakShields;
  }
  if (streak.streakShieldDates !== undefined) {
    kid.streakShieldDates =
      streak.streakShieldDates.length > 0 ? streak.streakShieldDates : undefined;
    rtdbUpdates[`data/kids/${kid.id}/streakShieldDates`] =
      streak.streakShieldDates.length > 0 ? streak.streakShieldDates : null;
  }
  if (streak.streakShieldLastMilestone !== undefined) {
    kid.streakShieldLastMilestone = streak.streakShieldLastMilestone;
    rtdbUpdates[`data/kids/${kid.id}/streakShieldLastMilestone`] = streak.streakShieldLastMilestone;
  }
}

function formatShieldNote(streak: StreakUpdate): string {
  const parts: string[] = [];
  if (streak.shieldUsedDates && streak.shieldUsedDates.length > 0) {
    parts.push('🛡️ Streak Shield saved your streak!');
  }
  if (streak.shieldEarned) {
    parts.push('🛡️ Earned a new Streak Shield!');
  }
  return parts.join(' ');
}

export function buildUpdateSettingsMutation(
  currentData: RoomData,
  patch: Partial<RoomSettings>,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const nextSettings: RoomSettings = { ...nextData.settings, ...patch };
  nextData.settings = nextSettings;
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      'data/settings': nextSettings
    },
    result: undefined
  };
}

/**
 * 1-Tap Family Vacation / Sick Pause toggle.
 * - Turning ON records `streakPauseStartedDate` = today (room TZ) so every day until resumed bridges streaks.
 * - Turning OFF freezes all elapsed dates `[streakPauseStartedDate .. today]` into `streakPauseDates` (max 120)
 *   so historical continuity stays intact after resuming.
 */
export function buildSetStreakPauseMutation(
  currentData: RoomData,
  active: boolean,
  reason?: string,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const tz = nextData.settings.timeZone;
  const today = getRoomDateKey(nowMs, tz);
  const existingPaused = getEffectivePausedDates(nextData.settings, today);

  if (active) {
    existingPaused.add(today);
    const sorted = Array.from(existingPaused).sort();
    const trimmed = sorted.length > 120 ? sorted.slice(sorted.length - 120) : sorted;
    const cleanReason = (reason ?? nextData.settings.streakPauseReason ?? '').trim().slice(0, 80);
    nextData.settings = {
      ...nextData.settings,
      streakPauseActive: true,
      streakPauseReason: cleanReason || undefined,
      streakPauseStartedDate: nextData.settings.streakPauseActive
        ? nextData.settings.streakPauseStartedDate ?? today
        : today,
      streakPauseDates: trimmed
    };
  } else {
    const sorted = Array.from(existingPaused).sort();
    const trimmed = sorted.length > 120 ? sorted.slice(sorted.length - 120) : sorted;
    nextData.settings = {
      ...nextData.settings,
      streakPauseActive: false,
      streakPauseReason: undefined,
      streakPauseStartedDate: undefined,
      streakPauseDates: trimmed.length > 0 ? trimmed : undefined
    };
  }

  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      'data/settings': nextData.settings
    },
    alert: {
      type: 'streak_pause',
      targetRole: 'all',
      title: active ? '🏖️ Family Streak Pause On' : '🔥 Streaks Back On!',
      body: active
        ? nextData.settings.streakPauseReason
          ? `${nextData.settings.streakPauseReason} — all streaks are safely protected.`
          : 'Vacation / rest mode enabled — all streaks are safely protected.'
        : 'Welcome back! Daily chore streaks have resumed right where you left off.'
    },
    result: undefined
  };
}

export function buildAddKidMutation(
  currentData: RoomData,
  input: { name: string; avatar: string; color: string },
  nowMs = Date.now()
): MutationPlan<string> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const kidId = generateId('kid');
  const kid: KidProfile = {
    id: kidId,
    name: input.name.trim(),
    avatar: input.avatar,
    color: input.color,
    streakCurrent: 0,
    streakBest: 0,
    streakShields: 0,
    streakShieldLastMilestone: 0,
    badges: {}
  };
  nextData.kids[kidId] = kid;
  nextData.kidOrder.push(kidId);
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      'data/kidOrder': nextData.kidOrder,
      [`data/kids/${kidId}`]: kid
    },
    result: kidId
  };
}

export function buildUpdateKidProfileMutation(
  currentData: RoomData,
  kidId: string,
  patch: { name?: string; avatar?: string; color?: string; uiMode?: KidUiMode },
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const kid = nextData.kids[kidId];
  const rtdbUpdates: Record<string, unknown> = { updatedAt: nowMs };
  if (patch.name !== undefined) {
    const clean = patch.name.trim();
    if (kid) kid.name = clean;
    rtdbUpdates[`data/kids/${kidId}/name`] = clean;
  }
  if (patch.avatar !== undefined) {
    if (kid) kid.avatar = patch.avatar;
    rtdbUpdates[`data/kids/${kidId}/avatar`] = patch.avatar;
  }
  if (patch.color !== undefined) {
    if (kid) kid.color = patch.color;
    rtdbUpdates[`data/kids/${kidId}/color`] = patch.color;
  }
  if (patch.uiMode !== undefined) {
    const mode: KidUiMode = patch.uiMode === 'junior' ? 'junior' : 'standard';
    if (kid) kid.uiMode = mode;
    rtdbUpdates[`data/kids/${kidId}/uiMode`] = mode;
  }
  return { nextData, rtdbUpdates, result: undefined };
}

export function buildUpdateParentHandoffNoteMutation(
  currentData: RoomData,
  note: string,
  actor?: ActorInfo,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  const cleanNote = note.trim().slice(0, 400);
  const actorLabel = actor?.label?.trim().slice(0, 60) || 'Parent';
  nextData.settings = {
    ...nextData.settings,
    parentHandoffNote: cleanNote || undefined,
    parentHandoffUpdatedBy: cleanNote ? actorLabel : undefined,
    parentHandoffUpdatedAt: cleanNote ? nowMs : undefined
  };
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      'data/settings/parentHandoffNote': cleanNote || null,
      'data/settings/parentHandoffUpdatedBy': cleanNote ? actorLabel : null,
      'data/settings/parentHandoffUpdatedAt': cleanNote ? nowMs : null
    },
    result: undefined
  };
}

export function buildRemoveKidMutation(
  currentData: RoomData,
  kidId: string,
  nowMs = Date.now()
): MutationPlan<void> {
  const nextData = normalizeRoomData(structuredClone(currentData));
  delete nextData.kids[kidId];
  nextData.kidOrder = nextData.kidOrder.filter((id) => id !== kidId);
  return {
    nextData,
    rtdbUpdates: {
      updatedAt: nowMs,
      [`data/kids/${kidId}`]: null,
      'data/kidOrder': nextData.kidOrder
    },
    result: undefined
  };
}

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

export interface SubmitChoreResult {
  autoApproved: boolean;
  awardedDb?: number;
  newBadges: string[];
  shieldUsed?: boolean;
  shieldEarned?: boolean;
}

export interface PhotoProofPayload {
  photoUrl: string;
  photoStoragePath?: string;
  photoExpiresAt: number;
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

      const wasChecklistComplete =
        Boolean(sanitizedSteps && sanitizedSteps.length > 0 && sanitizedSteps.every(Boolean));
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
      // Explicitly omit parent-only approval/match fields on kid goal writes so RTDB rules allow it.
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

export interface FamilyQuestInput {
  title: string;
  icon: string;
  metric: FamilyQuestMetric;
  targetCount: number;
  rewardLabel: string;
  bonusDbPerKid?: number;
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

export interface MysteryBountyInput {
  title: string;
  description: string;
  icon: string;
  valueDb: number;
}

/**
 * GAME-04: Parent drops or clears a Weekend Mystery Bounty ("Golden Envelope").
 * Creates the underlying one-time bounty chore so once a kid reveals the envelope,
 * it flows seamlessly through claim -> submit -> approve -> streak/badges.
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
 * Kid-initiated — omits root `updatedAt` for RTDB rule safety.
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
 * Kid-initiated — omits root `updatedAt` for RTDB rule safety.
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
