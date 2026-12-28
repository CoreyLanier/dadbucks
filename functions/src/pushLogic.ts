/**
 * Pure Web Push logic for Dadbucks Cloud Functions V2 (`BLAZE-02`):
 * - Time-zone-aware Quiet Hours (supports midnight wrap-around e.g. 21:00–07:00)
 * - Authorized FCM recipient selection
 * - 60-second burst coalescing so kids submitting 4 chores in a row send 1 tidy summary push
 */

export interface PushAlertPayload {
  id: string;
  type: string;
  targetRole: 'parent' | 'kid' | 'all';
  kidId?: string;
  title: string;
  body: string;
  createdAt: number;
  fromUid?: string;
}

export interface StoredFcmToken {
  token: string;
  role: 'parent' | 'kid';
  kidId?: string;
  updatedAt?: number;
}

export interface PushThrottleState {
  lastSentAt: number;
  burstCount: number;
}

export const BURST_COALESCE_WINDOW_MS = 60_000;

function parseMinutes(hhmm: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export function getLocalMinutesOfDay(nowMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || 'America/Chicago',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const parts = dtf.formatToParts(new Date(nowMs));
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const rawHour = parseInt(map.hour ?? '0', 10);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = parseInt(map.minute ?? '0', 10);
  return hour * 60 + minute;
}

/**
 * Returns true if `nowMs` falls inside `[startHHMM, endHHMM)` in `timeZone`.
 * Correctly handles overnight windows such as `21:00` to `07:00`.
 */
export function isWithinQuietHours(
  nowMs: number,
  timeZone: string,
  startHHMM = '21:00',
  endHHMM = '07:00'
): boolean {
  const start = parseMinutes(startHHMM);
  const end = parseMinutes(endHHMM);
  if (start === null || end === null || start === end) return false;

  const current = getLocalMinutesOfDay(nowMs, timeZone);
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight wrap (e.g. 21:00 -> 07:00)
  return current >= start || current < end;
}

export interface PushTarget {
  uid: string;
  token: string;
}

/**
 * Selects only authorized parent or paired-kid FCM tokens matching the alert's targetRole,
 * excluding the sender (`alert.fromUid`).
 */
export function selectPushTargets(
  tokens: Record<string, StoredFcmToken> | undefined,
  alert: PushAlertPayload,
  authContext: {
    ownerUid?: string;
    parentUids?: Record<string, boolean>;
    kidUids?: Record<string, { kidId?: string }>;
  }
): PushTarget[] {
  if (!tokens || typeof tokens !== 'object') return [];
  const targets: PushTarget[] = [];
  const seenTokens = new Set<string>();

  for (const [uid, rec] of Object.entries(tokens)) {
    if (!rec || typeof rec.token !== 'string' || rec.token.length < 10) continue;
    if (alert.fromUid && uid === alert.fromUid) continue;

    const isAuthorizedParent =
      uid === authContext.ownerUid || authContext.parentUids?.[uid] === true;
    const pairedKidId = authContext.kidUids?.[uid]?.kidId;

    let match = false;
    if (alert.targetRole === 'parent') {
      match = isAuthorizedParent && rec.role === 'parent';
    } else if (alert.targetRole === 'kid') {
      match =
        Boolean(pairedKidId) &&
        rec.role === 'kid' &&
        (!alert.kidId || pairedKidId === alert.kidId);
    } else if (alert.targetRole === 'all') {
      match = isAuthorizedParent || Boolean(pairedKidId);
    }

    if (match && !seenTokens.has(rec.token)) {
      seenTokens.add(rec.token);
      targets.push({ uid, token: rec.token });
    }
  }

  return targets;
}

export interface CoalescedPushDecision {
  title: string;
  body: string;
  tag: string;
  nextThrottle: PushThrottleState;
  wasCoalesced: boolean;
}

/**
 * Coalesces rapid bursts of alerts targeting the same audience within 60 seconds
 * into a single collapsible notification tag (`dadbucks-{roomId}-{targetKey}`).
 */
export function buildCoalescedPush(
  roomId: string,
  alert: PushAlertPayload,
  prevThrottle: PushThrottleState | undefined,
  nowMs: number,
  windowMs = BURST_COALESCE_WINDOW_MS
): CoalescedPushDecision {
  const targetKey =
    alert.targetRole === 'kid' && alert.kidId ? `kid_${alert.kidId}` : alert.targetRole;
  const tag = `dadbucks-${roomId}-${targetKey}`;

  if (prevThrottle && nowMs - prevThrottle.lastSentAt >= 0 && nowMs - prevThrottle.lastSentAt <= windowMs) {
    const burstCount = (prevThrottle.burstCount || 1) + 1;
    return {
      title: `Dadbucks (${burstCount} updates)`,
      body: `${alert.title} — ${alert.body}`.slice(0, 140),
      tag,
      nextThrottle: { lastSentAt: nowMs, burstCount },
      wasCoalesced: true
    };
  }

  return {
    title: alert.title,
    body: alert.body,
    tag,
    nextThrottle: { lastSentAt: nowMs, burstCount: 1 },
    wasCoalesced: false
  };
}
