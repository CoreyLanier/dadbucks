import { initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { onValueCreated } from 'firebase-functions/v2/database';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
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
  validateAtomicClaimTransition,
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

    // Automatically prune stale / unregistered FCM tokens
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
 * Preserves claim metadata, notes, and ledger history while deleting the photo binary.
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
 * BLAZE-04: Atomic parent chore claim approval/rejection (prevents concurrent co-parent double-credits).
 */
export const atomicResolveChoreClaim = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid || request.auth?.token.firebase?.sign_in_provider === 'anonymous') {
    throw new HttpsError('unauthenticated', 'Verified parent account required.');
  }
  const { roomId, claimId, action, awardedDb, feedback } = request.data as {
    roomId: string;
    claimId: string;
    action: 'approve' | 'reject';
    awardedDb?: number;
    feedback?: string;
  };
  if (!roomId || !claimId || (action !== 'approve' && action !== 'reject')) {
    throw new HttpsError('invalid-argument', 'Missing roomId, claimId, or valid action.');
  }

  const actorLabel = await assertAuthorizedParent(roomId, uid);
  const db = getDatabase();
  const claimRef = db.ref(`rooms/${roomId}/data/choreClaims/${claimId}`);
  const nowMs = Date.now();

  const txResult = await claimRef.transaction((current) => {
    const check = validateAtomicClaimTransition(current, action);
    if (!check.ok) return; // abort transaction
    return {
      ...current,
      status: action === 'approve' ? 'approved' : 'rejected',
      resolvedAt: nowMs,
      awardedDb: action === 'approve' ? Math.max(0, Math.round(Number(awardedDb) || 0)) : undefined,
      parentFeedback: feedback?.trim() || undefined,
      actorUid: uid,
      actorLabel
    };
  });

  if (!txResult.committed) {
    throw new HttpsError('failed-precondition', 'Claim was already resolved by another parent.');
  }

  const claim = txResult.snapshot.val() as { kidId: string; choreId: string; awardedDb?: number };
  const amount = Math.max(0, Math.round(claim.awardedDb ?? 0));
  const updates: Record<string, unknown> = { updatedAt: nowMs };

  if (action === 'approve' && amount > 0) {
    const choreTitle = (await db.ref(`rooms/${roomId}/data/chores/${claim.choreId}/title`).get()).val() || 'Chore';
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

  await db.ref(`rooms/${roomId}`).update(updates);
  return { ok: true, status: action === 'approve' ? 'approved' : 'rejected', awardedDb: amount };
});

/**
 * BLAZE-04: Atomic parent redemption resolution (prevents double-debit on concurrent approvals).
 */
export const atomicResolveRedemption = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid || request.auth?.token.firebase?.sign_in_provider === 'anonymous') {
    throw new HttpsError('unauthenticated', 'Verified parent account required.');
  }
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
    return {
      ...current,
      status: action === 'decline' ? 'declined' : action === 'fulfill' ? 'fulfilled' : 'approved',
      parentNote: parentNote?.trim() || current.parentNote || undefined,
      resolvedAt: current.resolvedAt ?? nowMs,
      fulfilledAt: action === 'fulfill' ? nowMs : current.fulfilledAt,
      actorUid: uid,
      actorLabel
    };
  });

  if (!txResult.committed) {
    throw new HttpsError('failed-precondition', 'Redemption was already resolved.');
  }

  const red = txResult.snapshot.val() as { kidId: string; costDb: number; rewardTitle: string };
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

  await db.ref(`rooms/${roomId}`).update(updates);
  return { ok: true, debited: shouldDebit };
});
