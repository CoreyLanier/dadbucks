import type {
  ActorInfo,
  KidProfile,
  KidUiMode,
  RoomData,
  RoomSettings
} from '../../types/dadbucks';
import { getRoomDateKey } from '../chores';
import { getEffectivePausedDates } from '../gamification';
import { generateId, normalizeRoomData } from '../normalize';
import type { MutationPlan } from './types';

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
