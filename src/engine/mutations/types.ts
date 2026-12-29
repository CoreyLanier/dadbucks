import type {
  AlertEvent,
  FamilyQuestMetric,
  KidProfile,
  RoomData
} from '../../types/dadbucks';
import type { StreakUpdate } from '../gamification';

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

export interface FamilyQuestInput {
  title: string;
  icon: string;
  metric: FamilyQuestMetric;
  targetCount: number;
  rewardLabel: string;
  bonusDbPerKid?: number;
}

export interface MysteryBountyInput {
  title: string;
  description: string;
  icon: string;
  valueDb: number;
}

export function applyStreakToKid(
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

export function formatShieldNote(streak: StreakUpdate): string {
  const parts: string[] = [];
  if (streak.shieldUsedDates && streak.shieldUsedDates.length > 0) {
    parts.push('🛡️ Streak Shield saved your streak!');
  }
  if (streak.shieldEarned) {
    parts.push('🛡️ Earned a new Streak Shield!');
  }
  return parts.join(' ');
}
