import type {
  AvatarFrameId,
  BanknoteThemeId,
  CustomGoal,
  FamilyQuest,
  KidUiMode,
  MysteryBounty,
  RoomData,
  RoomSettings,
  RoutineSlot
} from '../types/dadbucks';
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
  const rawMaxIou = merged.maxIouDebtDb;
  if (typeof rawMaxIou === 'number' && Number.isFinite(rawMaxIou)) {
    merged.maxIouDebtDb = Math.min(500, Math.max(0, Math.round(rawMaxIou)));
  } else {
    merged.maxIouDebtDb = 25;
  }
  merged.quietHoursEnabled = merged.quietHoursEnabled !== false;
  const hhmmRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  merged.quietHoursStart =
    typeof merged.quietHoursStart === 'string' && hhmmRe.test(merged.quietHoursStart)
      ? merged.quietHoursStart
      : '21:00';
  merged.quietHoursEnd =
    typeof merged.quietHoursEnd === 'string' && hhmmRe.test(merged.quietHoursEnd)
      ? merged.quietHoursEnd
      : '07:00';
  if (typeof merged.fcmVapidKey === 'string') {
    merged.fcmVapidKey = merged.fcmVapidKey.trim().slice(0, 200) || undefined;
  }
  return merged;
}

function normalizeCustomGoal(raw: unknown): CustomGoal | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const g = raw as Partial<CustomGoal>;
  const title = typeof g.title === 'string' ? g.title.trim().slice(0, 80) : '';
  const targetDb = Number(g.targetDb);
  if (!title || !Number.isFinite(targetDb)) return undefined;
  const out: CustomGoal = {
    title,
    icon: typeof g.icon === 'string' && g.icon.trim() ? g.icon.trim().slice(0, 12) : '🎯',
    targetDb: Math.max(1, Math.round(targetDb))
  };
  if (typeof g.retailPriceUsd === 'number' && Number.isFinite(g.retailPriceUsd) && g.retailPriceUsd > 0) {
    out.retailPriceUsd = Math.min(10000, Math.round(g.retailPriceUsd * 100) / 100);
  }
  if (g.rateDbPerUsd === 10 || g.rateDbPerUsd === 12 || g.rateDbPerUsd === 20) {
    out.rateDbPerUsd = g.rateDbPerUsd;
  }
  if (typeof g.parentApproved === 'boolean') {
    out.parentApproved = g.parentApproved;
  }
  if (typeof g.parentMatchPct === 'number' && Number.isFinite(g.parentMatchPct)) {
    out.parentMatchPct = Math.min(50, Math.max(0, Math.round(g.parentMatchPct)));
  }
  if (typeof g.matchAwarded === 'boolean') {
    out.matchAwarded = g.matchAwarded;
  }
  return out;
}

function normalizeFamilyQuest(raw: unknown): FamilyQuest | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const q = raw as Partial<FamilyQuest>;
  const title = typeof q.title === 'string' ? q.title.trim().slice(0, 100) : '';
  const weekKey = typeof q.weekKey === 'string' ? q.weekKey.trim() : '';
  const targetCount = Number(q.targetCount);
  if (!title || !weekKey || !Number.isFinite(targetCount) || targetCount < 1) return undefined;
  const out: FamilyQuest = {
    id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : 'quest_active',
    weekKey,
    title,
    icon: typeof q.icon === 'string' && q.icon.trim() ? q.icon.trim().slice(0, 12) : '🤝',
    metric: q.metric === 'db_earned' ? 'db_earned' : 'chores_completed',
    targetCount: Math.max(1, Math.round(targetCount)),
    rewardLabel: typeof q.rewardLabel === 'string' ? q.rewardLabel.trim().slice(0, 100) : 'Family Celebration',
    createdAt: typeof q.createdAt === 'number' && Number.isFinite(q.createdAt) ? q.createdAt : Date.now()
  };
  if (typeof q.bonusDbPerKid === 'number' && Number.isFinite(q.bonusDbPerKid) && q.bonusDbPerKid > 0) {
    out.bonusDbPerKid = Math.min(20, Math.round(q.bonusDbPerKid));
  }
  if (typeof q.claimedAt === 'number' && Number.isFinite(q.claimedAt)) {
    out.claimedAt = q.claimedAt;
  }
  if (typeof q.claimedByLabel === 'string' && q.claimedByLabel.trim()) {
    out.claimedByLabel = q.claimedByLabel.trim().slice(0, 60);
  }
  return out;
}

const VALID_ROUTINE_SLOTS = new Set<RoutineSlot>(['morning', 'after_school', 'bedtime']);

function normalizeRoutineSlot(raw: unknown): RoutineSlot | undefined {
  return typeof raw === 'string' && VALID_ROUTINE_SLOTS.has(raw as RoutineSlot)
    ? (raw as RoutineSlot)
    : undefined;
}

const VALID_BANKNOTE_THEMES = new Set<BanknoteThemeId>([
  'classic_mint',
  'gold_bullion',
  'aurora_holo',
  'midnight_sapphire',
  'crimson_royal'
]);

const VALID_AVATAR_FRAMES = new Set<AvatarFrameId>([
  'none',
  'emerald_ring',
  'flame_aura',
  'gold_laurel',
  'diamond_prism'
]);

function normalizeBanknoteTheme(raw: unknown): BanknoteThemeId {
  return typeof raw === 'string' && VALID_BANKNOTE_THEMES.has(raw as BanknoteThemeId)
    ? (raw as BanknoteThemeId)
    : 'classic_mint';
}

function normalizeAvatarFrame(raw: unknown): AvatarFrameId {
  return typeof raw === 'string' && VALID_AVATAR_FRAMES.has(raw as AvatarFrameId)
    ? (raw as AvatarFrameId)
    : 'none';
}

function normalizeMysteryBounty(raw: unknown): MysteryBounty | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const m = raw as Partial<MysteryBounty>;
  const title = typeof m.title === 'string' ? m.title.trim().slice(0, 80) : '';
  const choreId = typeof m.choreId === 'string' ? m.choreId.trim() : '';
  const weekKey = typeof m.weekKey === 'string' ? m.weekKey.trim() : '';
  if (!title || !choreId || !weekKey) return undefined;
  const out: MysteryBounty = {
    id: typeof m.id === 'string' && m.id.trim() ? m.id.trim() : 'mystery_active',
    weekKey,
    title,
    description: typeof m.description === 'string' ? m.description.trim().slice(0, 180) : '',
    icon: typeof m.icon === 'string' && m.icon.trim() ? m.icon.trim().slice(0, 12) : '✉️',
    valueDb: Math.max(1, Math.min(30, Math.round(Number(m.valueDb) || 5))),
    choreId,
    createdAt: typeof m.createdAt === 'number' && Number.isFinite(m.createdAt) ? m.createdAt : Date.now()
  };
  if (typeof m.revealedAt === 'number' && Number.isFinite(m.revealedAt)) {
    out.revealedAt = m.revealedAt;
  }
  if (typeof m.revealedByKidId === 'string' && m.revealedByKidId.trim()) {
    out.revealedByKidId = m.revealedByKidId.trim().slice(0, 40);
  }
  return out;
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
        banknoteTheme: normalizeBanknoteTheme(k.banknoteTheme),
        avatarFrame: normalizeAvatarFrame(k.avatarFrame),
        customGoal: normalizeCustomGoal(k.customGoal),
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
        requirePhotoProof: Boolean(c.requirePhotoProof),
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
    ledger: src.ledger && typeof src.ledger === 'object' ? { ...src.ledger } : {},
    familyQuest: normalizeFamilyQuest(src.familyQuest),
    mysteryBounty: normalizeMysteryBounty(src.mysteryBounty)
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
