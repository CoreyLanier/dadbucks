/**
 * Pure server-side post-transaction effects for Blaze atomic parent callables (`BLAZE-04`).
 * Computes alert pruning, chronological streaks + Streak Shields, badge unlocks, and balance checks
 * without any browser or Firebase SDK dependency so Vitest can test it deterministically.
 */
import { getRoomDateKeyInTz, MAX_ROOM_ALERTS, stripUndefinedDeep } from './snapshotLogic.js';

export interface ServerAlertInput {
  type: string;
  targetRole: 'parent' | 'kid' | 'all';
  kidId?: string;
  title: string;
  body: string;
  celebrate?: boolean;
  fromUid?: string;
}

export interface ServerKidRecord {
  id: string;
  name?: string;
  streakCurrent?: number;
  streakBest?: number;
  lastChoreDate?: string;
  streakShields?: number;
  streakShieldDates?: string[];
  streakShieldLastMilestone?: number;
  badges?: Record<string, number>;
}

export interface ServerClaimRecord {
  id: string;
  choreId: string;
  kidId: string;
  status: string;
  submittedAt?: number;
  resolvedAt?: number;
  awardedDb?: number;
  wasOnTime?: boolean;
  completedSteps?: boolean[];
}

export interface ServerChoreRecord {
  id: string;
  title?: string;
  valueDb?: number;
  assignmentType?: string;
}

export interface ServerLedgerRecord {
  id: string;
  kidId: string;
  type: string;
  amountDb: number;
}

export interface ServerRoomData {
  settings?: {
    timeZone?: string;
    allowNegativeBalance?: boolean;
    streakPauseActive?: boolean;
    streakPauseStartedDate?: string;
    streakPauseDates?: string[];
  };
  kids?: Record<string, ServerKidRecord>;
  chores?: Record<string, ServerChoreRecord>;
  choreClaims?: Record<string, ServerClaimRecord>;
  redemptions?: Record<string, { id: string; kidId: string; costDb: number; status: string; category?: string }>;
  ledger?: Record<string, ServerLedgerRecord>;
}

function makeServerId(prefix: string, nowMs: number): string {
  return `${prefix}_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function nextDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

function buildPausedSet(
  settings: ServerRoomData['settings'],
  upToDateKey: string
): Set<string> {
  const paused = new Set<string>(settings?.streakPauseDates ?? []);
  if (settings?.streakPauseActive && settings.streakPauseStartedDate) {
    let cur = settings.streakPauseStartedDate;
    let safety = 0;
    while (cur <= upToDateKey && safety < 366) {
      paused.add(cur);
      cur = nextDateKey(cur);
      safety += 1;
    }
  }
  return paused;
}

/**
 * Builds an `alerts/{id}` multi-path write AND prunes stale alerts past `MAX_ROOM_ALERTS` (50).
 */
export function buildServerAlertUpdates(
  existingAlerts: Record<string, { id?: string; createdAt?: number }> | undefined,
  alert: ServerAlertInput,
  nowMs: number
): Record<string, unknown> {
  const id = makeServerId('alert', nowMs);
  const newAlert = stripUndefinedDeep({
    ...alert,
    id,
    createdAt: nowMs
  });
  const updates: Record<string, unknown> = {
    [`alerts/${id}`]: newAlert
  };

  const merged: Array<{ id: string; createdAt: number }> = [
    { id, createdAt: nowMs },
    ...Object.entries(existingAlerts ?? {}).map(([k, v]) => ({
      id: v?.id || k,
      createdAt: Number(v?.createdAt) || 0
    }))
  ].sort((a, b) => b.createdAt - a.createdAt);

  for (const stale of merged.slice(MAX_ROOM_ALERTS)) {
    updates[`alerts/${stale.id}`] = null;
  }
  return updates;
}

/**
 * Computes available and ledger Dadbucks for a kid on the server (used to re-verify
 * sibling transfer balance inside `atomicResolveKidRequest`).
 */
export function computeServerKidBalance(
  data: ServerRoomData,
  kidId: string
): { ledgerDb: number; heldDb: number; availableDb: number } {
  let ledgerDb = 0;
  for (const entry of Object.values(data.ledger ?? {})) {
    if (!entry || entry.kidId !== kidId) continue;
    const amt = Math.max(0, Math.round(Number(entry.amountDb) || 0));
    if (
      entry.type === 'chore_earned' ||
      entry.type === 'bonus' ||
      entry.type === 'gift' ||
      entry.type === 'transfer_in' ||
      entry.type === 'iou_advance'
    ) {
      ledgerDb += amt;
    } else if (
      entry.type === 'redemption' ||
      entry.type === 'fine' ||
      entry.type === 'custom_spend' ||
      entry.type === 'transfer_out' ||
      entry.type === 'iou_repay'
    ) {
      ledgerDb -= amt;
    }
  }

  let heldDb = 0;
  for (const red of Object.values(data.redemptions ?? {})) {
    if (red && red.kidId === kidId && red.status === 'pending') {
      heldDb += Math.max(0, Math.round(Number(red.costDb) || 0));
    }
  }

  return {
    ledgerDb,
    heldDb,
    availableDb: ledgerDb - heldDb
  };
}

/**
 * Computes chronological streak, Streak Shields (1 per 7d, max 2), and core badge unlocks
 * after an atomic chore claim approval on the server.
 */
export function computeServerClaimApprovalEffects(
  data: ServerRoomData,
  claim: ServerClaimRecord,
  awardedDb: number,
  nowMs: number,
  clientSuggestedBadges?: string[]
): {
  rtdbUpdates: Record<string, unknown>;
  newBadges: string[];
  shieldNote: string;
} {
  const rtdbUpdates: Record<string, unknown> = {};
  const kid = data.kids?.[claim.kidId];
  if (!kid) {
    return { rtdbUpdates, newBadges: [], shieldNote: '' };
  }

  const tz = data.settings?.timeZone || 'America/Chicago';
  const todayKey = getRoomDateKeyInTz(nowMs, tz);
  const claimDateKey = getRoomDateKeyInTz(claim.submittedAt ?? nowMs, tz);
  const maxKey = claimDateKey > todayKey ? claimDateKey : todayKey;
  const paused = buildPausedSet(data.settings, maxKey);

  const activeDatesSet = new Set<string>();
  for (const c of Object.values(data.choreClaims ?? {})) {
    if (c && c.kidId === claim.kidId && c.status === 'approved') {
      activeDatesSet.add(getRoomDateKeyInTz(c.submittedAt ?? c.resolvedAt ?? nowMs, tz));
    }
  }
  activeDatesSet.add(claimDateKey);
  const activeDates = Array.from(activeDatesSet).sort();

  let shields = Math.min(2, Math.max(0, Math.round(kid.streakShields ?? 0)));
  const shieldDates = new Set<string>(kid.streakShieldDates ?? []);
  let lastMilestone = Math.max(0, Math.round(kid.streakShieldLastMilestone ?? 0));
  let shieldEarned = false;
  let shieldUsed = false;

  let streakCurrent = 0;
  let streakBest = Math.max(0, Math.round(kid.streakBest ?? 0));

  for (let i = 0; i < activeDates.length; i++) {
    const d = activeDates[i];
    if (i === 0) {
      streakCurrent = 1;
    } else {
      const prev = activeDates[i - 1];
      let cursor = nextDateKey(prev);
      const unbridged: string[] = [];
      let safety = 0;
      while (cursor < d && safety < 366) {
        if (!paused.has(cursor) && !shieldDates.has(cursor)) {
          unbridged.push(cursor);
        }
        cursor = nextDateKey(cursor);
        safety += 1;
      }
      if (unbridged.length === 0) {
        streakCurrent += 1;
      } else if (unbridged.length <= shields) {
        for (const gapDay of unbridged) {
          shieldDates.add(gapDay);
          shields -= 1;
          shieldUsed = true;
        }
        streakCurrent += 1;
      } else {
        streakCurrent = 1;
      }
    }

    if (streakCurrent > streakBest) streakBest = streakCurrent;
    const milestone = Math.floor(streakCurrent / 7) * 7;
    if (milestone >= 7 && milestone > lastMilestone) {
      lastMilestone = milestone;
      if (shields < 2) {
        shields += 1;
        shieldEarned = true;
      }
    }
  }

  const lastChoreDate = activeDates[activeDates.length - 1] ?? claimDateKey;
  const shieldDatesArr = Array.from(shieldDates).sort().slice(-60);

  rtdbUpdates[`data/kids/${claim.kidId}/streakCurrent`] = streakCurrent;
  rtdbUpdates[`data/kids/${claim.kidId}/streakBest`] = streakBest;
  rtdbUpdates[`data/kids/${claim.kidId}/lastChoreDate`] = lastChoreDate;
  rtdbUpdates[`data/kids/${claim.kidId}/streakShields`] = shields;
  rtdbUpdates[`data/kids/${claim.kidId}/streakShieldDates`] =
    shieldDatesArr.length > 0 ? shieldDatesArr : null;
  rtdbUpdates[`data/kids/${claim.kidId}/streakShieldLastMilestone`] = lastMilestone;

  // Evaluate badges (server-verified core milestones + validated client hints)
  const existingBadges = kid.badges ?? {};
  const approvedCount = Object.values(data.choreClaims ?? {}).filter(
    (c) => c && c.kidId === claim.kidId && c.status === 'approved'
  ).length;
  const bal = computeServerKidBalance(data, claim.kidId);
  const projectedBalance = bal.availableDb + Math.max(0, awardedDb);
  const chore = data.chores?.[claim.choreId];

  const candidates = new Set<string>(
    (clientSuggestedBadges ?? []).filter((id) => /^[a-z0-9_]{2,40}$/.test(id))
  );
  if (approvedCount >= 1) candidates.add('first_chore');
  if (approvedCount >= 10) candidates.add('chores_10');
  if (approvedCount >= 25) candidates.add('chores_25');
  if (approvedCount >= 50) candidates.add('chores_50');
  if (approvedCount >= 100) candidates.add('chores_100');
  if (streakCurrent >= 3) candidates.add('streak_3');
  if (streakCurrent >= 7) candidates.add('streak_7');
  if (streakCurrent >= 14) candidates.add('streak_14');
  if (streakCurrent >= 30) candidates.add('streak_30');
  if (claim.wasOnTime) candidates.add('early_bird');
  if (chore?.assignmentType === 'bounty') candidates.add('bounty_hunter');
  if (claim.completedSteps && claim.completedSteps.length > 0 && claim.completedSteps.every(Boolean)) {
    candidates.add('checklist_champ');
  }
  if (awardedDb === 0 && (chore?.valueDb ?? 0) === 0) {
    candidates.add('habit_hero');
  }
  if (shieldEarned) candidates.add('shield_earner');
  if (projectedBalance >= 25) candidates.add('saver_25');
  if (projectedBalance >= 50) candidates.add('saver_50');
  if (projectedBalance >= 100) candidates.add('saver_100');
  if (projectedBalance >= 250) candidates.add('saver_250');

  const newBadges: string[] = [];
  for (const badgeId of candidates) {
    if (!existingBadges[badgeId]) {
      newBadges.push(badgeId);
      rtdbUpdates[`data/kids/${claim.kidId}/badges/${badgeId}`] = nowMs;
    }
  }

  const notes: string[] = [];
  if (shieldUsed) notes.push('🛡️ Streak Shield saved your streak!');
  if (shieldEarned) notes.push('🛡️ Earned a new Streak Shield!');

  return {
    rtdbUpdates,
    newBadges,
    shieldNote: notes.join(' ')
  };
}
