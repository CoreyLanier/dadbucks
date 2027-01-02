import { createHash } from 'node:crypto';

export interface KidAccessRecord {
  googleEmail?: string;
  pinHash?: string;
  updatedAt?: number;
}

export interface KidPinMatch {
  kidId: string;
  name: string;
  avatar: string;
}

export interface KidPinThrottleState {
  windowStartMs?: number;
  failedCount?: number;
}

export const PIN_THROTTLE_WINDOW_MS = 15 * 60_000;
export const PIN_THROTTLE_MAX_FAILS = 10;

export function sanitizeRoomIdServer(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

export function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

export function normalizeEmail(email: string | undefined | null): string {
  return (email ?? '').trim().toLowerCase();
}

export function hashKidPinServer(pin: string, roomId: string, kidId: string): string {
  const cleanPin = pin.trim();
  const cleanRoomId = sanitizeRoomIdServer(roomId);
  const payload = `dadbucks-kid-pin-v1:${cleanRoomId}:${kidId.trim()}:${cleanPin}`;
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

export function evaluatePinThrottle(
  state: KidPinThrottleState | null | undefined,
  nowMs: number
): {
  allowed: boolean;
  retryAfterSec: number;
  nextStateOnFailure: { windowStartMs: number; failedCount: number };
} {
  const windowStart =
    typeof state?.windowStartMs === 'number' && nowMs - state.windowStartMs < PIN_THROTTLE_WINDOW_MS
      ? state.windowStartMs
      : nowMs;
  const currentFails =
    typeof state?.windowStartMs === 'number' && nowMs - state.windowStartMs < PIN_THROTTLE_WINDOW_MS
      ? Number(state?.failedCount ?? 0)
      : 0;

  if (currentFails >= PIN_THROTTLE_MAX_FAILS) {
    const remainingMs = Math.max(1000, PIN_THROTTLE_WINDOW_MS - (nowMs - windowStart));
    return {
      allowed: false,
      retryAfterSec: Math.ceil(remainingMs / 1000),
      nextStateOnFailure: { windowStartMs: windowStart, failedCount: currentFails }
    };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    nextStateOnFailure: { windowStartMs: windowStart, failedCount: currentFails + 1 }
  };
}

export function matchKidsByPin(
  roomId: string,
  pin: string,
  kidAccess: Record<string, KidAccessRecord> | null | undefined,
  kids: Record<string, { name?: string; avatar?: string }> | null | undefined,
  requestedKidId?: string
): KidPinMatch[] {
  if (!kidAccess || !kids || !isValidFourDigitPin(pin)) return [];
  const matches: KidPinMatch[] = [];

  for (const [kidId, access] of Object.entries(kidAccess)) {
    if (requestedKidId && kidId !== requestedKidId) continue;
    if (!access?.pinHash) continue;
    const kid = kids[kidId];
    if (!kid) continue;
    const expected = hashKidPinServer(pin, roomId, kidId);
    if (access.pinHash === expected) {
      matches.push({
        kidId,
        name: kid.name || kidId,
        avatar: kid.avatar || '🙂'
      });
    }
  }
  return matches;
}

export interface RoomLookupDoc {
  kidUids?: Record<string, { kidId?: string }>;
  kidAccess?: Record<string, KidAccessRecord>;
  data?: {
    kids?: Record<string, { name?: string }>;
  };
}

export function findKidRoomForGoogleUser(
  uid: string,
  email: string | undefined,
  emailVerified: boolean,
  rooms: Record<string, RoomLookupDoc> | null | undefined
): { roomId: string; kidId: string; source: 'existing_uid' | 'prelinked_email' } | null {
  if (!rooms) return null;

  // Pass 1: already approved in kidUids
  for (const [roomId, roomDoc] of Object.entries(rooms)) {
    const existingKidId = roomDoc?.kidUids?.[uid]?.kidId;
    if (typeof existingKidId === 'string' && existingKidId && roomDoc?.data?.kids?.[existingKidId]) {
      return { roomId, kidId: existingKidId, source: 'existing_uid' };
    }
  }

  // Pass 2: pre-linked Google email (only when email is verified by Google)
  const cleanEmail = normalizeEmail(email);
  if (!emailVerified || !cleanEmail) return null;

  for (const [roomId, roomDoc] of Object.entries(rooms)) {
    const accessMap = roomDoc?.kidAccess;
    if (!accessMap) continue;
    for (const [kidId, access] of Object.entries(accessMap)) {
      if (
        normalizeEmail(access?.googleEmail) === cleanEmail &&
        roomDoc?.data?.kids?.[kidId]
      ) {
        return { roomId, kidId, source: 'prelinked_email' };
      }
    }
  }

  return null;
}
