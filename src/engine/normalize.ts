import type { KidUiMode, RoomData, RoomSettings, RoutineSlot } from '../types/dadbucks';
import { getBrowserTimeZone } from '../data/starterTemplates';

/**
 * Firebase RTDB rejects any object containing `undefined` values.
 * Recursively strips `undefined` properties while preserving primitives,
 * null, arrays (filtering undefined items), and plain objects.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function generateId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function sanitizeRoomId(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDateKeyList(raw: unknown, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && DATE_KEY_RE.test(item)) {
      unique.add(item);
    }
  }
  const sorted = Array.from(unique).sort();
  return sorted.length > maxLen ? sorted.slice(sorted.length - maxLen) : sorted;
}

export function normalizeChecklist(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .map((s) => (typeof s === 'string' ? s.trim().slice(0, 120) : ''))
    .filter(Boolean)
    .slice(0, 12);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function defaultSettings(overrides: Partial<RoomSettings> = {}): RoomSettings {
  const merged: RoomSettings = {
    familyName: 'My Family',
    roomIcon: '💵',
    accentColor: '#10b981',
    timeZone: getBrowserTimeZone(),
    allowNegativeBalance: false,
    leaderboardShowBalances: false,
    enableKidTransfers: true,
    enableIouRequests: true,
    enableCloudSnapshots: true,
    bannerText: '',
    bannerIcon: '✨',
    bannerStyle: 'emerald',
    ...overrides
  };
  merged.streakPauseActive = Boolean(merged.streakPauseActive);
  if (merged.streakPauseReason !== undefined) {
    merged.streakPauseReason = String(merged.streakPauseReason).trim().slice(0, 80);
  }
  if (merged.streakPauseStartedDate && !DATE_KEY_RE.test(merged.streakPauseStartedDate)) {
    merged.streakPauseStartedDate = undefined;
  }
  const pauseDates = normalizeDateKeyList(merged.streakPauseDates, 120);
  merged.streakPauseDates = pauseDates.length > 0 ? pauseDates : undefined;
  if (typeof merged.kioskPinHash === 'string' && merged.kioskPinHash.trim().length > 0) {
    merged.kioskPinHash = merged.kioskPinHash.trim().slice(0, 128);
  } else {
    merged.kioskPinHash = undefined;
  }
  if (typeof merged.parentHandoffNote === 'string') {
    const clean = merged.parentHandoffNote.trim().slice(0, 400);
    merged.parentHandoffNote = clean || undefined;
  }
  if (typeof merged.parentHandoffUpdatedBy === 'string') {
    merged.parentHandoffUpdatedBy = merged.parentHandoffUpdatedBy.trim().slice(0, 60) || undefined;
  }
  if (typeof merged.parentHandoffUpdatedAt !== 'number' || !Number.isFinite(merged.parentHandoffUpdatedAt)) {
    merged.parentHandoffUpdatedAt = undefined;
  }
  return merged;
}

const VALID_ROUTINE_SLOTS = new Set<RoutineSlot>(['morning', 'after_school', 'bedtime']);

function normalizeRoutineSlot(raw: unknown): RoutineSlot | undefined {
  return typeof raw === 'string' && VALID_ROUTINE_SLOTS.has(raw as RoutineSlot)
    ? (raw as RoutineSlot)
    : undefined;
}

function normalizeKidUiMode(raw: unknown): KidUiMode {
  return raw === 'junior' ? 'junior' : 'standard';
}

/**
 * RTDB drops empty objects/arrays. Normalize every loaded room snapshot
 * so UI and engines can always safely iterate without null checks.
 */
export function normalizeRoomData(raw: Partial<RoomData> | null | undefined): RoomData {
  const src = raw ?? {};
  const kids: RoomData['kids'] = {};
  if (src.kids && typeof src.kids === 'object') {
    for (const [id, k] of Object.entries(src.kids)) {
      if (!k) continue;
      const shieldDates = normalizeDateKeyList(k.streakShieldDates, 90);
      kids[id] = {
        ...k,
        id: k.id || id,
        uiMode: normalizeKidUiMode(k.uiMode),
        streakCurrent: Number(k.streakCurrent) || 0,
        streakBest: Number(k.streakBest) || 0,
        streakShields: Math.min(2, Math.max(0, Math.round(Number(k.streakShields) || 0))),
        streakShieldDates: shieldDates.length > 0 ? shieldDates : undefined,
        streakShieldLastMilestone: Math.max(0, Math.round(Number(k.streakShieldLastMilestone) || 0)),
        badges: k.badges && typeof k.badges === 'object' ? { ...k.badges } : {}
      };
    }
  }

  const rawOrder = Array.isArray(src.kidOrder) ? src.kidOrder : [];
  const kidOrder = rawOrder.filter((id) => id in kids);
  for (const id of Object.keys(kids)) {
    if (!kidOrder.includes(id)) kidOrder.push(id);
  }

  const chores: RoomData['chores'] = {};
  if (src.chores && typeof src.chores === 'object') {
    for (const [id, c] of Object.entries(src.chores)) {
      if (!c) continue;
      const rawVal = Number(c.valueDb);
      const valueDb = Number.isFinite(rawVal) ? Math.max(0, Math.round(rawVal)) : 1;
      chores[id] = {
        ...c,
        id: c.id || id,
        checklist: normalizeChecklist(c.checklist),
        routineSlot: normalizeRoutineSlot(c.routineSlot),
        assignedKidIds: Array.isArray(c.assignedKidIds) ? c.assignedKidIds : [],
        daysOfWeek: Array.isArray(c.daysOfWeek) ? c.daysOfWeek : undefined,
        valueDb,
        onTimeBonusDb: c.onTimeBonusDb ? Math.max(0, Math.round(Number(c.onTimeBonusDb))) : 0,
        latePenaltyDb: c.latePenaltyDb ? Math.max(0, Math.round(Number(c.latePenaltyDb))) : 0,
        autoApprove: Boolean(c.autoApprove),
        archived: Boolean(c.archived)
      };
    }
  }

  const rewards: RoomData['rewards'] = {};
  if (src.rewards && typeof src.rewards === 'object') {
    for (const [id, r] of Object.entries(src.rewards)) {
      if (!r) continue;
      rewards[id] = {
        ...r,
        id: r.id || id,
        costDb: Math.max(1, Math.round(Number(r.costDb) || 1)),
        featured: Boolean(r.featured),
        active: r.active !== false,
        allowedKidIds: Array.isArray(r.allowedKidIds) ? r.allowedKidIds : undefined
      };
    }
  }

  return {
    settings: defaultSettings(src.settings),
    kidOrder,
    kids,
    chores,
    choreClaims: src.choreClaims && typeof src.choreClaims === 'object' ? { ...src.choreClaims } : {},
    rewards,
    redemptions: src.redemptions && typeof src.redemptions === 'object' ? { ...src.redemptions } : {},
    requests: src.requests && typeof src.requests === 'object' ? { ...src.requests } : {},
    ledger: src.ledger && typeof src.ledger === 'object' ? { ...src.ledger } : {}
  };
}

export function formatDb(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  return `${n} DB`;
}

export function formatSignedDb(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  if (n > 0) return `+${n} DB`;
  if (n < 0) return `−${Math.abs(n)} DB`;
  return '0 DB';
}

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.round((nowMs - timestampMs) / 1000);
  if (diffSec < 45) return 'just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestampMs).toLocaleDateString();
}
