/**
 * Pure Snapshot, Photo Expiry & Atomic Transition Helpers (`BLAZE-03`, `BLAZE-04`).
 * Kept Firebase-SDK-free so Vitest can verify every edge case deterministically.
 */

export const MAX_CLOUD_SNAPSHOTS = 10;
export const MAX_ROOM_ALERTS = 50;

export interface MinimalSnapshot {
  id: string;
  createdAt: number;
  trigger?: string;
  label?: string;
}

export interface MinimalRoomForSnapshot {
  updatedAt?: number;
  data?: {
    settings?: {
      timeZone?: string;
      enableCloudSnapshots?: boolean;
    };
  };
  snapshots?: Record<string, MinimalSnapshot>;
}

/**
 * Recursively strips `undefined` object keys so Firebase Admin RTDB transactions
 * and multi-path `.update()` calls never fail on `undefined` property values.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function getRoomDateKeyInTz(nowMs: number, timeZone = 'America/Chicago'): string {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = dtf.formatToParts(new Date(nowMs));
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Determines whether the 3:00 AM daily scheduler should create a new daily snapshot
 * for a room (skips disabled rooms, already-saved today, or unchanged rooms).
 */
export function shouldCreateDailySnapshot(
  room: MinimalRoomForSnapshot,
  nowMs: number
): { shouldCreate: boolean; todayKey: string; reason: string } {
  const tz = room.data?.settings?.timeZone || 'America/Chicago';
  const todayKey = getRoomDateKeyInTz(nowMs, tz);

  if (room.data?.settings?.enableCloudSnapshots === false) {
    return { shouldCreate: false, todayKey, reason: 'disabled' };
  }

  const snaps = Object.values(room.snapshots ?? {});
  const alreadySavedToday = snaps.some(
    (s) => s.trigger === 'daily' && getRoomDateKeyInTz(s.createdAt, tz) === todayKey
  );
  if (alreadySavedToday) {
    return { shouldCreate: false, todayKey, reason: 'already_saved_today' };
  }

  const latestSnapAt = snaps.reduce((max, s) => (s.createdAt > max ? s.createdAt : max), 0);
  if (latestSnapAt > 0 && typeof room.updatedAt === 'number' && room.updatedAt <= latestSnapAt) {
    return { shouldCreate: false, todayKey, reason: 'no_changes_since_last_snapshot' };
  }

  return { shouldCreate: true, todayKey, reason: 'due' };
}

/**
 * Returns snapshot IDs to prune so at most `maxSnapshots` (default 10) remain.
 */
export function computePrunedSnapshotIds(
  snapshots: Record<string, MinimalSnapshot> | undefined,
  maxSnapshots = MAX_CLOUD_SNAPSHOTS
): string[] {
  if (!snapshots) return [];
  const sorted = Object.values(snapshots).sort((a, b) => b.createdAt - a.createdAt);
  return sorted.slice(maxSnapshots).map((s) => s.id);
}

/**
 * Finds chore claims whose 14-day photo proof retention has elapsed (`BLAZE-03`).
 */
export function findExpiredPhotoClaimIds(
  claims:
    | Record<
        string,
        {
          photoUrl?: string;
          photoStoragePath?: string;
          photoExpiresAt?: number;
          photoExpired?: boolean;
        }
      >
    | undefined,
  nowMs: number
): Array<{ claimId: string; photoStoragePath?: string }> {
  if (!claims) return [];
  const expired: Array<{ claimId: string; photoStoragePath?: string }> = [];
  for (const [claimId, claim] of Object.entries(claims)) {
    if (!claim || claim.photoExpired) continue;
    if (!claim.photoUrl && !claim.photoStoragePath) continue;
    if (typeof claim.photoExpiresAt === 'number' && claim.photoExpiresAt <= nowMs) {
      expired.push({ claimId, photoStoragePath: claim.photoStoragePath });
    }
  }
  return expired;
}

/**
 * Idempotency guard for `atomicResolveChoreClaim` so concurrent co-parent approvals
 * can never double-credit a chore (`BLAZE-04`).
 */
export function validateAtomicClaimTransition(
  claim: { status?: string } | null | undefined,
  action: 'approve' | 'reject'
): { ok: boolean; error?: string } {
  if (!claim) return { ok: false, error: 'Claim not found.' };
  if (claim.status === 'approved') {
    return { ok: false, error: 'Chore claim was already approved.' };
  }
  if (claim.status === 'rejected' && action === 'reject') {
    return { ok: false, error: 'Chore claim was already sent back for redo.' };
  }
  if (claim.status !== 'pending_approval' && claim.status !== 'claimed') {
    return { ok: false, error: `Cannot ${action} claim in status "${claim.status}".` };
  }
  return { ok: true };
}

/**
 * Idempotency guard for `atomicResolveRedemption` (`BLAZE-04`).
 */
export function validateAtomicRedemptionTransition(
  redemption: { status?: string } | null | undefined,
  action: 'approve' | 'fulfill' | 'decline'
): { ok: boolean; shouldDebit: boolean; error?: string } {
  if (!redemption) return { ok: false, shouldDebit: false, error: 'Redemption not found.' };
  if (redemption.status === 'declined' || redemption.status === 'fulfilled') {
    return {
      ok: false,
      shouldDebit: false,
      error: `Redemption is already ${redemption.status}.`
    };
  }
  if (action === 'approve' && redemption.status === 'approved') {
    return { ok: false, shouldDebit: false, error: 'Redemption is already approved.' };
  }
  const shouldDebit = action !== 'decline' && redemption.status === 'pending';
  return { ok: true, shouldDebit };
}

/**
 * Idempotency guard for `atomicResolveKidRequest` (`BLAZE-04`).
 */
export function validateAtomicKidRequestTransition(
  req: { status?: string } | null | undefined
): { ok: boolean; error?: string } {
  if (!req) return { ok: false, error: 'Request not found.' };
  if (req.status !== 'pending') {
    return { ok: false, error: 'This request has already been resolved.' };
  }
  return { ok: true };
}
