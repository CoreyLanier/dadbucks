import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { onValueCreated } from 'firebase-functions/v2/database';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  buildServerAlertUpdates,
  computeServerClaimApprovalEffects,
  computeServerKidBalance,
  type ServerClaimRecord,
  type ServerRoomData
} from './atomicEffects.js';
import {
  evaluatePinThrottle,
  findKidRoomForGoogleUser,
  isValidFourDigitPin,
  matchKidsByPin,
  normalizeEmail,
  sanitizeRoomIdServer,
  type KidAccessRecord,
  type KidPinThrottleState,
  type RoomLookupDoc
} from './kidAuthLogic.js';
import {
  buildCoalescedPush,
  isWithinQuietHours,
  selectPushTargets,
  type PushAlertPayload,
  type PushThrottleState,
  type StoredFcmToken
} from './pushLogic.js';
import {
  computePrunedSnapshotIds,
  findExpiredPhotoClaimIds,
  MAX_CLOUD_SNAPSHOTS,
  shouldCreateDailySnapshot,
  stripUndefinedDeep,
  validateAtomicClaimTransition,
  validateAtomicKidRequestTransition,
  validateAtomicRedemptionTransition
} from './snapshotLogic.js';

initializeApp();

const REGION = 'us-central1';

async function assertAuthorizedParent(roomId: string, uid: string): Promise<string> {
  const db = getDatabase();
  const [ownerSnap, parentSnap, profileSnap] = await Promise.all([
    db.ref(`rooms/${roomId}/ownerUid`).get(),
    db.ref(`rooms/${roomId}/parentUids/${uid}`).get(),
    db.ref(`rooms/${roomId}/parentProfiles/${uid}/label`).get()
  ]);

  const isParent = ownerSnap.val() === uid || parentSnap.val() === true;
  if (!isParent) {
    throw new HttpsError('permission-denied', 'Only verified room parents can perform this action.');
  }
  const label = profileSnap.val();
  return typeof label === 'string' && label.trim() ? label.trim() : 'Parent';
}

function assertVerifiedParentCaller(auth: { uid?: string; token?: { firebase?: { sign_in_provider?: string } } } | undefined): string {
  const uid = auth?.uid;
  if (!uid || auth?.token?.firebase?.sign_in_provider === 'anonymous') {
    throw new HttpsError('unauthenticated', 'Verified parent account required.');
  }
  return uid;
}

/**
 * BLAZE-02: Background Web Push (FCM) with Quiet Hours & 60s burst coalescing.
 */
export const onAlertCreated = onValueCreated(
  {
    region: REGION,
    ref: '/rooms/{roomId}/alerts/{alertId}'
  },
  async (event) => {
    const roomId = event.params.roomId;
    const alertId = event.params.alertId;
    const raw = event.data.val() as Partial<PushAlertPayload> | null;
    if (!raw || !raw.title || !raw.targetRole) return;

    const alert: PushAlertPayload = {
      id: raw.id || alertId,
      type: raw.type || 'banner',
      targetRole: raw.targetRole,
      kidId: raw.kidId,
      title: raw.title,
      body: raw.body || '',
      createdAt: raw.createdAt || Date.now(),
      fromUid: raw.fromUid
    };

    const db = getDatabase();
    const roomRef = db.ref(`rooms/${roomId}`);
    const [settingsSnap, ownerSnap, parentUidsSnap, kidUidsSnap, tokensSnap] = await Promise.all([
      roomRef.child('data/settings').get(),
      roomRef.child('ownerUid').get(),
      roomRef.child('parentUids').get(),
      roomRef.child('kidUids').get(),
      roomRef.child('fcmTokens').get()
    ]);

    const settings = (settingsSnap.val() as Record<string, unknown> | null) ?? {};
    const timeZone = typeof settings.timeZone === 'string' ? settings.timeZone : 'America/Chicago';
    const quietEnabled = settings.quietHoursEnabled !== false;
    const quietStart = typeof settings.quietHoursStart === 'string' ? settings.quietHoursStart : '21:00';
    const quietEnd = typeof settings.quietHoursEnd === 'string' ? settings.quietHoursEnd : '07:00';

    const nowMs = Date.now();
    if (quietEnabled && isWithinQuietHours(nowMs, timeZone, quietStart, quietEnd)) {
      return;
    }

    const targets = selectPushTargets(
      (tokensSnap.val() as Record<string, StoredFcmToken> | null) ?? undefined,
      alert,
      {
        ownerUid: ownerSnap.val() || undefined,
        parentUids: parentUidsSnap.val() || undefined,
        kidUids: kidUidsSnap.val() || undefined
      }
    );
    if (targets.length === 0) return;

    const targetKey =
      alert.targetRole === 'kid' && alert.kidId ? `kid_${alert.kidId}` : alert.targetRole;
    const throttleRef = roomRef.child(`pushThrottle/${targetKey}`);
    const prevThrottle = (await throttleRef.get()).val() as PushThrottleState | null;
    const decision = buildCoalescedPush(roomId, alert, prevThrottle ?? undefined, nowMs);
    await throttleRef.set(decision.nextThrottle);

    const response = await getMessaging().sendEachForMulticast({
      tokens: targets.map((t) => t.token),
      notification: {
        title: decision.title,
        body: decision.body
      },
      webpush: {
        notification: {
          title: decision.title,
          body: decision.body,
          icon: './icon-192.png',
          tag: decision.tag
        }
      },
      data: {
        roomId,
        alertId: alert.id,
        type: alert.type,
        tag: decision.tag
      }
    });

    const staleRemovals: Record<string, null> = {};
    response.responses.forEach((res, idx) => {
      if (
        !res.success &&
        (res.error?.code === 'messaging/registration-token-not-registered' ||
          res.error?.code === 'messaging/invalid-registration-token')
      ) {
        staleRemovals[`fcmTokens/${targets[idx].uid}`] = null;
      }
    });
    if (Object.keys(staleRemovals).length > 0) {
      await roomRef.update(staleRemovals);
    }
  }
);

/**
 * BLAZE-04: 3:00 AM daily automated Cloud Snapshots across all active rooms (max 10 retained).
 */
export const dailyRoomSnapshots = onSchedule(
  {
    region: REGION,
    schedule: '0 3 * * *',
    timeZone: 'America/Chicago'
  },
  async () => {
    const db = getDatabase();
    const roomsSnap = await db.ref('rooms').get();
    if (!roomsSnap.exists()) return;

    const nowMs = Date.now();
    const rooms = roomsSnap.val() as Record<string, Record<string, unknown>>;

    for (const [roomId, roomDoc] of Object.entries(rooms)) {
      if (!roomDoc || typeof roomDoc !== 'object' || !roomDoc.data) continue;
      const check = shouldCreateDailySnapshot(roomDoc as never, nowMs);
      if (!check.shouldCreate) continue;

      const data = roomDoc.data as Record<string, unknown>;
      const kidCount = Array.isArray(data.kidOrder) ? data.kidOrder.length : 0;
      const choreCount = data.chores && typeof data.chores === 'object' ? Object.keys(data.chores).length : 0;
      const rewardCount = data.rewards && typeof data.rewards === 'object' ? Object.keys(data.rewards).length : 0;

      const snapId = `snap_daily_${check.todayKey.replace(/-/g, '')}`;
      const newSnap = {
        id: snapId,
        createdAt: nowMs,
        label: `Daily Auto-Save (${check.todayKey})`,
        trigger: 'daily',
        summary: `${kidCount} kids · ${choreCount} chores · ${rewardCount} rewards`,
        data
      };

      const existingSnaps = (roomDoc.snapshots as Record<string, { id: string; createdAt: number }> | undefined) ?? {};
      const mergedSnaps = { ...existingSnaps, [snapId]: newSnap };
      const toPrune = computePrunedSnapshotIds(mergedSnaps, MAX_CLOUD_SNAPSHOTS);

      const updates: Record<string, unknown> = {
        [`snapshots/${snapId}`]: newSnap
      };
      for (const staleId of toPrune) {
        updates[`snapshots/${staleId}`] = null;
      }

      await db.ref(`rooms/${roomId}`).update(updates);
    }
  }
);

/**
 * BLAZE-03: Daily 3:15 AM cleanup of 14-day expired chore photo proofs in Cloud Storage.
 */
export const cleanupExpiredPhotoProofs = onSchedule(
  {
    region: REGION,
    schedule: '15 3 * * *',
    timeZone: 'America/Chicago'
  },
  async () => {
    const db = getDatabase();
    const bucket = getStorage().bucket();
    const roomsSnap = await db.ref('rooms').get();
    if (!roomsSnap.exists()) return;

    const nowMs = Date.now();
    const rooms = roomsSnap.val() as Record<string, { data?: { choreClaims?: Record<string, Record<string, unknown>> } }>;

    for (const [roomId, roomDoc] of Object.entries(rooms)) {
      const expired = findExpiredPhotoClaimIds(roomDoc?.data?.choreClaims as never, nowMs);
      if (expired.length === 0) continue;

      const updates: Record<string, unknown> = {};
      for (const item of expired) {
        if (item.photoStoragePath) {
          await bucket.file(item.photoStoragePath).delete({ ignoreNotFound: true }).catch(() => {});
        }
        updates[`data/choreClaims/${item.claimId}/photoUrl`] = null;
        updates[`data/choreClaims/${item.claimId}/photoStoragePath`] = null;
        updates[`data/choreClaims/${item.claimId}/photoExpired`] = true;
      }

      await db.ref(`rooms/${roomId}`).update(updates);
    }
  }
);

/**
 * BLAZE-04: Atomic parent chore claim approval/rejection (prevents concurrent co-parent double-credits,
 * updates streaks/shields/badges, and emits pruned alerts for Web Push).
 */
export const atomicResolveChoreClaim = onCall({ region: REGION }, async (request) => {
  const uid = assertVerifiedParentCaller(request.auth);
  const { roomId, claimId, action, awardedDb, feedback, suggestedBadges } = request.data as {
    roomId: string;
    claimId: string;
    action: 'approve' | 'reject';
    awardedDb?: number;
    feedback?: string;
    suggestedBadges?: string[];
  };
  if (!roomId || !claimId || (action !== 'approve' && action !== 'reject')) {
    throw new HttpsError('invalid-argument', 'Missing roomId, claimId, or valid action.');
  }

  const actorLabel = await assertAuthorizedParent(roomId, uid);
  const db = getDatabase();
  const claimRef = db.ref(`rooms/${roomId}/data/choreClaims/${claimId}`);
  const nowMs = Date.now();

  let resolvedAward = Math.max(0, Math.round(Number(awardedDb ?? 0)));
  if (action === 'approve' && awardedDb === undefined) {
    const existingClaimSnap = await claimRef.get();
    const choreId = existingClaimSnap.val()?.choreId as string | undefined;
    if (choreId) {
      const valSnap = await db.ref(`rooms/${roomId}/data/chores/${choreId}/valueDb`).get();
      resolvedAward = Math.max(0, Math.round(Number(valSnap.val() ?? 1)));
    }
  }

  const cleanFeedback =
    action === 'reject'
      ? feedback?.trim() || 'Please double-check and try again.'
      : feedback?.trim() || undefined;

  const txResult = await claimRef.transaction((current) => {
    const check = validateAtomicClaimTransition(current, action);
    if (!check.ok) return;
    return stripUndefinedDeep({
      ...current,
      status: action === 'approve' ? 'approved' : 'rejected',
      resolvedAt: nowMs,
      awardedDb: action === 'approve' ? resolvedAward : undefined,
      parentFeedback: cleanFeedback,
      actorUid: uid,
      actorLabel
    });
  });

  if (!txResult.committed) {
    throw new HttpsError('failed-precondition', 'Claim was already resolved by another parent.');
  }

  const claim = txResult.snapshot.val() as ServerClaimRecord;
  const [dataSnap, alertsSnap] = await Promise.all([
    db.ref(`rooms/${roomId}/data`).get(),
    db.ref(`rooms/${roomId}/alerts`).get()
  ]);
  const roomData = (dataSnap.val() as ServerRoomData | null) ?? {};
  const existingAlerts = (alertsSnap.val() as Record<string, { id?: string; createdAt?: number }> | null) ?? undefined;
  const choreTitle = roomData.chores?.[claim.choreId]?.title || 'Chore';

  const updates: Record<string, unknown> = { updatedAt: nowMs };
  let newBadges: string[] = [];

  if (action === 'reject') {
    Object.assign(
      updates,
      buildServerAlertUpdates(
        existingAlerts,
        {
          type: 'chore_rejected',
          targetRole: 'kid',
          kidId: claim.kidId,
          title: `Redo requested: ${choreTitle}`,
          body: feedback?.trim() || 'Check feedback and resubmit.',
          fromUid: uid
        },
        nowMs
      )
    );
  } else {
    const amount = Math.max(0, Math.round(claim.awardedDb ?? resolvedAward));
    if (amount > 0) {
      const txId = `tx_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      updates[`data/ledger/${txId}`] = {
        id: txId,
        kidId: claim.kidId,
        type: 'chore_earned',
        amountDb: amount,
        note: choreTitle,
        relatedId: claimId,
        createdAt: nowMs,
        createdBy: 'parent',
        actorUid: uid,
        actorLabel
      };
    }

    const effects = computeServerClaimApprovalEffects(
      roomData,
      claim,
      amount,
      nowMs,
      suggestedBadges
    );
    newBadges = effects.newBadges;
    Object.assign(updates, effects.rtdbUpdates);
    Object.assign(
      updates,
      buildServerAlertUpdates(
        existingAlerts,
        {
          type: 'chore_approved',
          targetRole: 'kid',
          kidId: claim.kidId,
          title: amount > 0 ? `Approved! +${amount} DB` : 'Approved! Habit complete ✓',
          body: effects.shieldNote ? `${choreTitle} · ${effects.shieldNote}` : choreTitle,
          celebrate: true,
          fromUid: uid
        },
        nowMs
      )
    );
  }

  await db.ref(`rooms/${roomId}`).update(stripUndefinedDeep(updates));
  return {
    ok: true,
    status: action === 'approve' ? 'approved' : 'rejected',
    awardedDb: action === 'approve' ? Math.max(0, Math.round(claim.awardedDb ?? resolvedAward)) : 0,
    newBadges
  };
});

/**
 * BLAZE-04: Atomic batch chore approval (commits per-claim RTDB transactions so concurrent
 * co-parent triage never double-awards any claim in the batch).
 */
export const atomicBatchApproveClaims = onCall({ region: REGION }, async (request) => {
  const uid = assertVerifiedParentCaller(request.auth);
  const { roomId, items } = request.data as {
    roomId: string;
    items: Array<{ claimId: string; awardedDb?: number; suggestedBadges?: string[] }>;
  };
  if (!roomId || !Array.isArray(items)) {
    throw new HttpsError('invalid-argument', 'Missing roomId or items array.');
  }

  const actorLabel = await assertAuthorizedParent(roomId, uid);
  const db = getDatabase();
  const nowMs = Date.now();

  const [initialDataSnap, alertsSnap] = await Promise.all([
    db.ref(`rooms/${roomId}/data`).get(),
    db.ref(`rooms/${roomId}/alerts`).get()
  ]);
  const workingData = ((initialDataSnap.val() as ServerRoomData | null) ?? {});
  workingData.choreClaims = workingData.choreClaims ?? {};
  workingData.ledger = workingData.ledger ?? {};
  workingData.kids = workingData.kids ?? {};

  let approvedCount = 0;
  let totalDb = 0;
  let newBadgesCount = 0;
  const updates: Record<string, unknown> = { updatedAt: nowMs };

  for (const item of items) {
    if (!item?.claimId) continue;
    const existing = workingData.choreClaims[item.claimId];
    const fallbackVal = existing ? workingData.chores?.[existing.choreId]?.valueDb ?? 1 : 1;
    const award = Math.max(0, Math.round(Number(item.awardedDb ?? fallbackVal)));

    const claimRef = db.ref(`rooms/${roomId}/data/choreClaims/${item.claimId}`);
    const txResult = await claimRef.transaction((current) => {
      const check = validateAtomicClaimTransition(current, 'approve');
      if (!check.ok) return;
      return stripUndefinedDeep({
        ...current,
        status: 'approved',
        resolvedAt: nowMs,
        awardedDb: award,
        actorUid: uid,
        actorLabel
      });
    });

    if (!txResult.committed) continue;

    const committedClaim = txResult.snapshot.val() as ServerClaimRecord;
    workingData.choreClaims[item.claimId] = committedClaim;
    approvedCount += 1;
    totalDb += award;

    if (award > 0) {
      const choreTitle = workingData.chores?.[committedClaim.choreId]?.title || 'Chore';
      const txId = `tx_${nowMs.toString(36)}_${approvedCount}_${Math.random().toString(36).slice(2, 7)}`;
      const entry = {
        id: txId,
        kidId: committedClaim.kidId,
        type: 'chore_earned',
        amountDb: award,
        note: choreTitle,
        relatedId: item.claimId,
        createdAt: nowMs,
        createdBy: 'parent',
        actorUid: uid,
        actorLabel
      };
      workingData.ledger[txId] = entry;
      updates[`data/ledger/${txId}`] = entry;
    }

    const effects = computeServerClaimApprovalEffects(
      workingData,
      committedClaim,
      award,
      nowMs,
      item.suggestedBadges
    );
    newBadgesCount += effects.newBadges.length;
    Object.assign(updates, effects.rtdbUpdates);
    const kid = workingData.kids[committedClaim.kidId];
    if (kid) {
      kid.badges = kid.badges ?? {};
      for (const b of effects.newBadges) kid.badges[b] = nowMs;
    }
  }

  if (approvedCount > 0) {
    const existingAlerts = (alertsSnap.val() as Record<string, { id?: string; createdAt?: number }> | null) ?? undefined;
    Object.assign(
      updates,
      buildServerAlertUpdates(
        existingAlerts,
        {
          type: 'chore_approved',
          targetRole: 'all',
          title: `Batch approved ${approvedCount} ${approvedCount === 1 ? 'chore' : 'chores'}!`,
          body:
            totalDb > 0
              ? `+${totalDb} DB awarded by ${actorLabel}.`
              : `Family habits recorded by ${actorLabel}.`,
          celebrate: true,
          fromUid: uid
        },
        nowMs
      )
    );
    await db.ref(`rooms/${roomId}`).update(stripUndefinedDeep(updates));
  }

  return { ok: true, approvedCount, totalDb, newBadgesCount };
});

/**
 * BLAZE-04: Atomic parent redemption resolution (prevents double-debit on concurrent approvals).
 */
export const atomicResolveRedemption = onCall({ region: REGION }, async (request) => {
  const uid = assertVerifiedParentCaller(request.auth);
  const { roomId, redemptionId, action, parentNote } = request.data as {
    roomId: string;
    redemptionId: string;
    action: 'approve' | 'fulfill' | 'decline';
    parentNote?: string;
  };
  if (!roomId || !redemptionId || !['approve', 'fulfill', 'decline'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Missing roomId, redemptionId, or valid action.');
  }

  const actorLabel = await assertAuthorizedParent(roomId, uid);
  const db = getDatabase();
  const redRef = db.ref(`rooms/${roomId}/data/redemptions/${redemptionId}`);
  const nowMs = Date.now();
  let shouldDebit = false;

  const txResult = await redRef.transaction((current) => {
    const check = validateAtomicRedemptionTransition(current, action);
    if (!check.ok) return;
    shouldDebit = check.shouldDebit;
    return stripUndefinedDeep({
      ...current,
      status: action === 'decline' ? 'declined' : action === 'fulfill' ? 'fulfilled' : 'approved',
      parentNote: parentNote?.trim() || current.parentNote || undefined,
      resolvedAt: current.resolvedAt ?? nowMs,
      fulfilledAt: action === 'fulfill' ? nowMs : current.fulfilledAt,
      actorUid: uid,
      actorLabel
    });
  });

  if (!txResult.committed) {
    throw new HttpsError('failed-precondition', 'Redemption was already resolved.');
  }

  const red = txResult.snapshot.val() as {
    kidId: string;
    costDb: number;
    rewardTitle: string;
    category?: string;
  };
  const [kidBadgesSnap, alertsSnap] = await Promise.all([
    db.ref(`rooms/${roomId}/data/kids/${red.kidId}/badges`).get(),
    db.ref(`rooms/${roomId}/alerts`).get()
  ]);

  const updates: Record<string, unknown> = { updatedAt: nowMs };
  if (shouldDebit) {
    const txId = `tx_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    updates[`data/ledger/${txId}`] = {
      id: txId,
      kidId: red.kidId,
      type: 'redemption',
      amountDb: Math.max(1, Math.round(red.costDb || 1)),
      note: red.rewardTitle || 'Reward',
      relatedId: redemptionId,
      createdAt: nowMs,
      createdBy: 'parent',
      actorUid: uid,
      actorLabel
    };
  }

  if (action !== 'decline') {
    const existingBadges = (kidBadgesSnap.val() as Record<string, number> | null) ?? {};
    if (!existingBadges.first_redeem) {
      updates[`data/kids/${red.kidId}/badges/first_redeem`] = nowMs;
    }
    if (
      (red.category === 'outings' || red.category === 'treats') &&
      !existingBadges.family_treat
    ) {
      updates[`data/kids/${red.kidId}/badges/family_treat`] = nowMs;
    }
  }

  const existingAlerts = (alertsSnap.val() as Record<string, { id?: string; createdAt?: number }> | null) ?? undefined;
  Object.assign(
    updates,
    buildServerAlertUpdates(
      existingAlerts,
      action === 'decline'
        ? {
            type: 'redemption_declined',
            targetRole: 'kid',
            kidId: red.kidId,
            title: `Refunded: ${red.rewardTitle}`,
            body: parentNote?.trim() || `${red.costDb} DB returned to your wallet.`,
            fromUid: uid
          }
        : {
            type: action === 'fulfill' ? 'redemption_fulfilled' : 'redemption_approved',
            targetRole: 'kid',
            kidId: red.kidId,
            title: action === 'fulfill' ? `Enjoy: ${red.rewardTitle}!` : `Approved: ${red.rewardTitle}`,
            body: parentNote?.trim() || `${red.costDb} DB redeemed.`,
            celebrate: true,
            fromUid: uid
          },
      nowMs
    )
  );

  await db.ref(`rooms/${roomId}`).update(stripUndefinedDeep(updates));
  return { ok: true, debited: shouldDebit };
});

/**
 * BLAZE-04: Atomic parent resolution of sibling transfers & IOU requests (re-verifies sender
 * balance on latest server state inside the critical path to prevent concurrent overdrafts).
 */
export const atomicResolveKidRequest = onCall({ region: REGION }, async (request) => {
  const uid = assertVerifiedParentCaller(request.auth);
  const { roomId, requestId, action, parentNote } = request.data as {
    roomId: string;
    requestId: string;
    action: 'approve' | 'decline';
    parentNote?: string;
  };
  if (!roomId || !requestId || (action !== 'approve' && action !== 'decline')) {
    throw new HttpsError('invalid-argument', 'Missing roomId, requestId, or valid action.');
  }

  const actorLabel = await assertAuthorizedParent(roomId, uid);
  const db = getDatabase();
  const [dataSnap, alertsSnap] = await Promise.all([
    db.ref(`rooms/${roomId}/data`).get(),
    db.ref(`rooms/${roomId}/alerts`).get()
  ]);
  const roomData = (dataSnap.val() as ServerRoomData & {
    requests?: Record<
      string,
      {
        id: string;
        type: 'transfer' | 'iou';
        fromKidId: string;
        toKidId?: string;
        amountDb: number;
        note: string;
        status: string;
      }
    >;
  }) ?? {};

  const targetReq = roomData.requests?.[requestId];
  if (!targetReq) {
    throw new HttpsError('not-found', 'Request not found.');
  }
  if (targetReq.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'This request has already been resolved.');
  }

  if (action === 'approve' && targetReq.type === 'transfer') {
    if (!targetReq.toKidId || !roomData.kids?.[targetReq.toKidId]) {
      throw new HttpsError('failed-precondition', 'Recipient sibling profile not found.');
    }
    if (!roomData.settings?.allowNegativeBalance) {
      const bal = computeServerKidBalance(roomData, targetReq.fromKidId);
      if (bal.availableDb < 0 || bal.ledgerDb - targetReq.amountDb < 0) {
        throw new HttpsError(
          'failed-precondition',
          'Sender no longer has enough available Dadbucks for this transfer.'
        );
      }
    }
  }

  const reqRef = db.ref(`rooms/${roomId}/data/requests/${requestId}`);
  const nowMs = Date.now();
  const txResult = await reqRef.transaction((current) => {
    const check = validateAtomicKidRequestTransition(current);
    if (!check.ok) return;
    return stripUndefinedDeep({
      ...current,
      status: action === 'approve' ? 'approved' : 'declined',
      parentNote: parentNote?.trim() || undefined,
      resolvedAt: nowMs,
      actorUid: uid,
      actorLabel
    });
  });

  if (!txResult.committed) {
    throw new HttpsError('failed-precondition', 'This request has already been resolved.');
  }

  const updates: Record<string, unknown> = { updatedAt: nowMs };
  const existingAlerts = (alertsSnap.val() as Record<string, { id?: string; createdAt?: number }> | null) ?? undefined;

  if (action === 'decline') {
    Object.assign(
      updates,
      buildServerAlertUpdates(
        existingAlerts,
        {
          type: 'request_declined',
          targetRole: 'kid',
          kidId: targetReq.fromKidId,
          title: targetReq.type === 'transfer' ? 'Transfer declined' : 'IOU declined',
          body: parentNote?.trim() || 'No Dadbucks changed.',
          fromUid: uid
        },
        nowMs
      )
    );
  } else {
    if (targetReq.type === 'transfer' && targetReq.toKidId) {
      const outId = `tx_${nowMs.toString(36)}_out_${Math.random().toString(36).slice(2, 7)}`;
      const inId = `tx_${nowMs.toString(36)}_in_${Math.random().toString(36).slice(2, 7)}`;
      const toName = roomData.kids?.[targetReq.toKidId]?.name ?? 'Sibling';
      const fromName = roomData.kids?.[targetReq.fromKidId]?.name ?? 'Sibling';
      updates[`data/ledger/${outId}`] = {
        id: outId,
        kidId: targetReq.fromKidId,
        type: 'transfer_out',
        amountDb: targetReq.amountDb,
        note: `Sent to ${toName}: ${targetReq.note}`,
        relatedId: requestId,
        createdAt: nowMs,
        createdBy: 'parent',
        actorUid: uid,
        actorLabel
      };
      updates[`data/ledger/${inId}`] = {
        id: inId,
        kidId: targetReq.toKidId,
        type: 'transfer_in',
        amountDb: targetReq.amountDb,
        note: `From ${fromName}: ${targetReq.note}`,
        relatedId: requestId,
        createdAt: nowMs,
        createdBy: 'parent',
        actorUid: uid,
        actorLabel
      };
      if (!roomData.kids?.[targetReq.fromKidId]?.badges?.generous_sibling) {
        updates[`data/kids/${targetReq.fromKidId}/badges/generous_sibling`] = nowMs;
      }
    } else if (targetReq.type === 'iou') {
      const advId = `tx_${nowMs.toString(36)}_iou_${Math.random().toString(36).slice(2, 7)}`;
      updates[`data/ledger/${advId}`] = {
        id: advId,
        kidId: targetReq.fromKidId,
        type: 'iou_advance',
        amountDb: targetReq.amountDb,
        note: `IOU Advance: ${targetReq.note}`,
        relatedId: requestId,
        createdAt: nowMs,
        createdBy: 'parent',
        actorUid: uid,
        actorLabel
      };
    }

    Object.assign(
      updates,
      buildServerAlertUpdates(
        existingAlerts,
        {
          type: 'request_approved',
          targetRole: 'kid',
          kidId: targetReq.fromKidId,
          title:
            targetReq.type === 'transfer'
              ? `Transfer sent: ${targetReq.amountDb} DB`
              : `IOU approved: +${targetReq.amountDb} DB`,
          body: targetReq.note,
          celebrate: targetReq.type === 'iou',
          fromUid: uid
        },
        nowMs
      )
    );
  }

  await db.ref(`rooms/${roomId}`).update(stripUndefinedDeep(updates));
  return { ok: true };
});

/**
 * Kid 4-Digit PIN Sign-In: verifies a child's 4-digit PIN for a room and mints a
 * persistent Firebase Custom Auth Token so kids without a Google account stay signed in
 * and can re-enter anytime without needing a parent approval link.
 */
export const signInKidWithPin = onCall({ region: REGION }, async (request) => {
  const { roomId, pin, kidId } = (request.data ?? {}) as {
    roomId?: string;
    pin?: string;
    kidId?: string;
  };
  const cleanRoomId = sanitizeRoomIdServer(String(roomId ?? ''));
  const cleanPin = String(pin ?? '').trim();
  if (cleanRoomId.length < 3 || !isValidFourDigitPin(cleanPin)) {
    throw new HttpsError('invalid-argument', 'Enter a valid Room ID and 4-digit PIN.');
  }

  const db = getDatabase();
  const roomRef = db.ref(`rooms/${cleanRoomId}`);
  const nowMs = Date.now();

  const [throttleSnap, accessSnap, kidsSnap] = await Promise.all([
    roomRef.child('kidPinThrottle').get(),
    roomRef.child('kidAccess').get(),
    roomRef.child('data/kids').get()
  ]);

  if (!kidsSnap.exists()) {
    throw new HttpsError('permission-denied', 'Incorrect Room ID or 4-digit PIN.');
  }

  const throttle = evaluatePinThrottle(
    throttleSnap.val() as KidPinThrottleState | null,
    nowMs
  );
  if (!throttle.allowed) {
    throw new HttpsError(
      'resource-exhausted',
      `Too many incorrect PIN attempts. Try again in ${Math.ceil(throttle.retryAfterSec / 60)} minute(s).`
    );
  }

  const matches = matchKidsByPin(
    cleanRoomId,
    cleanPin,
    accessSnap.val() as Record<string, KidAccessRecord> | null,
    kidsSnap.val() as Record<string, { name?: string; avatar?: string }> | null,
    typeof kidId === 'string' && kidId.trim() ? kidId.trim() : undefined
  );

  if (matches.length === 0) {
    await roomRef.child('kidPinThrottle').set(throttle.nextStateOnFailure);
    throw new HttpsError('permission-denied', 'Incorrect Room ID or 4-digit PIN.');
  }

  if (matches.length > 1) {
    return { ambiguous: true, matches };
  }

  const match = matches[0];
  const deterministicUid = `kid_pin_${cleanRoomId}_${match.kidId}`;

  await Promise.all([
    roomRef.child('kidPinThrottle').remove(),
    roomRef.child(`kidUids/${deterministicUid}`).set({
      kidId: match.kidId,
      label: `${match.name} (PIN)`.slice(0, 60),
      authMethod: 'pin',
      approvedAt: nowMs
    })
  ]);

  const customToken = await getAuth().createCustomToken(deterministicUid, {
    role: 'kid',
    roomId: cleanRoomId,
    kidId: match.kidId
  });

  return {
    ambiguous: false,
    customToken,
    roomId: cleanRoomId,
    kidId: match.kidId,
    kidName: match.name
  };
});

/**
 * Kid Google Sign-In Auto-Discovery: resolves a Google-authenticated child to their
 * family room via `userKidRooms/{uid}`, existing `kidUids/{uid}`, or a parent pre-linked
 * `kidAccess/{kidId}/googleEmail`. Links their UID automatically so they stay signed in
 * across phones and tablets without needing a Room ID or parent invite link.
 */
export const resolveKidGoogleSignIn = onCall({ region: REGION }, async (request) => {
  const uid = assertVerifiedParentCaller(request.auth);
  const email = normalizeEmail(request.auth?.token?.email as string | undefined);
  const emailVerified = request.auth?.token?.email_verified === true;
  const db = getDatabase();
  const nowMs = Date.now();

  // Fast path: O(1) lookup via userKidRooms/{uid}
  const indexSnap = await db.ref(`userKidRooms/${uid}`).get();
  if (indexSnap.exists()) {
    const idx = indexSnap.val() as { roomId?: string; kidId?: string };
    if (idx.roomId && idx.kidId) {
      const verifySnap = await db.ref(`rooms/${idx.roomId}/kidUids/${uid}/kidId`).get();
      if (verifySnap.val() === idx.kidId) {
        return { found: true, roomId: idx.roomId, kidId: idx.kidId };
      }
    }
  }

  // Fallback / first-time pre-linked email lookup
  const roomsSnap = await db.ref('rooms').get();
  const match = findKidRoomForGoogleUser(
    uid,
    email,
    emailVerified,
    roomsSnap.val() as Record<string, RoomLookupDoc> | null
  );
  if (!match) {
    return { found: false };
  }

  const label = (
    (request.auth?.token?.name as string | undefined) ||
    (email ? email.split('@')[0] : 'Kid Google account')
  ).slice(0, 60);

  await Promise.all([
    db.ref(`rooms/${match.roomId}/kidUids/${uid}`).set(
      stripUndefinedDeep({
        kidId: match.kidId,
        label,
        email: email || undefined,
        authMethod: 'google',
        approvedAt: nowMs
      })
    ),
    db.ref(`userKidRooms/${uid}`).set({
      roomId: match.roomId,
      kidId: match.kidId,
      linkedAt: nowMs
    })
  ]);

  return { found: true, roomId: match.roomId, kidId: match.kidId };
});
