export type Role = 'parent' | 'kid';

export type KidUiMode = 'standard' | 'junior';

export type RoutineSlot = 'morning' | 'after_school' | 'bedtime';

export interface ActorInfo {
  uid?: string;
  label?: string;
}

export type BannerStyle = 'emerald' | 'gold' | 'blue' | 'purple';

export interface RoomSettings {
  familyName: string;
  roomIcon: string;
  accentColor: string;
  timeZone: string;
  allowNegativeBalance: boolean;
  leaderboardShowBalances: boolean;
  enableKidTransfers: boolean;
  enableIouRequests: boolean;
  enableCloudSnapshots: boolean;
  bannerText: string;
  bannerIcon: string;
  bannerStyle: BannerStyle;
  fcmVapidKey?: string;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string; // HH:mm in room time zone (default 21:00)
  quietHoursEnd?: string; // HH:mm in room time zone (default 07:00)
  lastMintReviewWeekKey?: string; // YYYY-Www of last completed Sunday Mint Review (PAR-04)
  streakPauseActive?: boolean;
  streakPauseReason?: string;
  streakPauseStartedDate?: string; // YYYY-MM-DD in room time zone
  streakPauseDates?: string[]; // sorted unique YYYY-MM-DD dates excused from streak breaks
  kioskPinHash?: string; // SHA-256 hex hash of 4-digit Parent PIN for Shared-Tablet Kiosk Mode
  parentHandoffNote?: string;
  parentHandoffUpdatedBy?: string;
  parentHandoffUpdatedAt?: number;
  maxIouDebtDb?: number; // ECON-04 IOU guardrail ceiling (default 25 DB)
}

export type BadgeId =
  | 'first_chore'
  | 'chore_10'
  | 'chore_25'
  | 'chore_50'
  | 'chore_100'
  | 'streak_3'
  | 'streak_7'
  | 'streak_14'
  | 'streak_30'
  | 'shield_bearer'
  | 'early_bird'
  | 'checklist_pro'
  | 'habit_hero'
  | 'bounty_hunter'
  | 'bounty_5'
  | 'weekly_10'
  | 'saver_50'
  | 'saver_100'
  | 'saver_250'
  | 'saver_500'
  | 'family_first'
  | 'goal_crusher'
  | 'coop_champion'
  | 'generous_sibling';

export interface CustomGoal {
  title: string;
  icon: string;
  targetDb: number;
  retailPriceUsd?: number;
  rateDbPerUsd?: 10 | 12 | 20;
  parentApproved?: boolean;
  parentMatchPct?: number; // 0..50
  matchAwarded?: boolean;
}

export type FamilyQuestMetric = 'chores_completed' | 'db_earned';

export interface FamilyQuest {
  id: string;
  weekKey: string;
  title: string;
  icon: string;
  metric: FamilyQuestMetric;
  targetCount: number;
  rewardLabel: string;
  bonusDbPerKid?: number;
  claimedAt?: number;
  claimedByLabel?: string;
  createdAt: number;
}

export type BanknoteThemeId =
  | 'classic_mint'
  | 'gold_bullion'
  | 'aurora_holo'
  | 'midnight_sapphire'
  | 'crimson_royal';

export type AvatarFrameId =
  | 'none'
  | 'emerald_ring'
  | 'flame_aura'
  | 'gold_laurel'
  | 'diamond_prism';

export interface MysteryBounty {
  id: string;
  weekKey: string;
  title: string;
  description: string;
  icon: string;
  valueDb: number;
  choreId: string;
  revealedAt?: number;
  revealedByKidId?: string;
  createdAt: number;
}

export interface KidProfile {
  id: string;
  name: string;
  avatar: string;
  color: string;
  uiMode?: KidUiMode;
  banknoteTheme?: BanknoteThemeId;
  avatarFrame?: AvatarFrameId;
  activeGoalId?: string;
  customGoal?: CustomGoal;
  streakCurrent: number;
  streakBest: number;
  lastChoreDate?: string; // YYYY-MM-DD in room time zone
  streakShields?: number; // 0..2 earned every 7 consecutive streak days
  streakShieldDates?: string[]; // YYYY-MM-DD dates bridged by a Streak Shield
  streakShieldLastMilestone?: number; // highest 7-day streak multiple rewarded in current run
  badges: Record<string, number>; // BadgeId -> unlockedAt timestamp
}

export type ChoreAssignmentType = 'specific' | 'everyone' | 'bounty';
export type ChoreScheduleType = 'once' | 'daily' | 'weekly' | 'custom_days';
export type DeadlineMode = 'none' | 'soft' | 'hard';

export interface Chore {
  id: string;
  title: string;
  description?: string;
  checklist?: string[]; // optional ordered sub-steps for kids to check off
  routineSlot?: RoutineSlot;
  icon: string;
  valueDb: number; // whole-number integer >= 0 (0 = graduated baseline family habit)
  assignmentType: ChoreAssignmentType;
  assignedKidIds: string[];
  scheduleType: ChoreScheduleType;
  daysOfWeek?: number[]; // 0=Sun..6=Sat for custom_days
  deadlineMode: DeadlineMode;
  dueDate?: string; // YYYY-MM-DD for 'once'
  dueTime?: string; // HH:mm in room time zone
  onTimeBonusDb?: number;
  latePenaltyDb?: number;
  autoApprove: boolean;
  requirePhotoProof?: boolean;
  archived: boolean;
  createdAt: number;
}

export type ChoreClaimStatus = 'claimed' | 'pending_approval' | 'approved' | 'rejected';

export interface ChoreClaim {
  id: string;
  choreId: string;
  periodKey: string; // 'once' | 'YYYY-MM-DD' | 'YYYY-Www'
  kidId: string;
  status: ChoreClaimStatus;
  kidNote?: string;
  completedSteps?: boolean[];
  photoUrl?: string;
  photoStoragePath?: string;
  photoExpiresAt?: number;
  photoExpired?: boolean;
  parentFeedback?: string;
  claimedAt?: number;
  submittedAt?: number;
  resolvedAt?: number;
  awardedDb?: number;
  wasOnTime?: boolean;
  actorUid?: string;
  actorLabel?: string;
}

export type RewardCategory =
  | 'privileges'
  | 'screen_time'
  | 'outings'
  | 'treats'
  | 'other'
  | 'cash_out';

export interface RewardItem {
  id: string;
  title: string;
  description?: string;
  checklist?: string[]; // optional ordered sub-steps for kids to check off
  routineSlot?: RoutineSlot;
  icon: string;
  costDb: number; // whole-number integer >= 1
  category: RewardCategory;
  featured: boolean;
  cooldownDays?: number;
  maxStock?: number;
  allowedKidIds?: string[];
  active: boolean;
  createdAt: number;
}

export type RedemptionStatus = 'pending' | 'approved' | 'fulfilled' | 'declined';

export interface RedemptionRequest {
  id: string;
  rewardId: string;
  rewardTitle: string;
  rewardIcon: string;
  category: RewardCategory;
  kidId: string;
  costDb: number;
  kidNote?: string;
  status: RedemptionStatus;
  parentNote?: string;
  createdAt: number;
  resolvedAt?: number;
  fulfilledAt?: number;
  actorUid?: string;
  actorLabel?: string;
}

export type KidRequestType = 'transfer' | 'iou';

export interface KidRequest {
  id: string;
  type: KidRequestType;
  fromKidId: string;
  toKidId?: string;
  amountDb: number;
  note: string;
  status: 'pending' | 'approved' | 'declined';
  parentNote?: string;
  createdAt: number;
  resolvedAt?: number;
  actorUid?: string;
  actorLabel?: string;
}

export type LedgerEntryType =
  | 'chore_earned'
  | 'bonus'
  | 'gift'
  | 'fine'
  | 'redemption'
  | 'custom_spend'
  | 'transfer_in'
  | 'transfer_out'
  | 'iou_advance'
  | 'iou_repay';

export interface LedgerEntry {
  id: string;
  kidId: string;
  type: LedgerEntryType;
  amountDb: number; // always positive integer
  note: string;
  relatedId?: string;
  createdAt: number;
  createdBy: 'parent' | 'auto';
  actorUid?: string;
  actorLabel?: string;
}

export interface AlertEvent {
  id: string;
  type:
    | 'chore_submitted'
    | 'chore_approved'
    | 'chore_rejected'
    | 'bounty_claimed'
    | 'bonus'
    | 'fine'
    | 'redemption_requested'
    | 'redemption_approved'
    | 'redemption_fulfilled'
    | 'redemption_declined'
    | 'request_created'
    | 'request_approved'
    | 'request_declined'
    | 'badge_unlocked'
    | 'streak_pause'
    | 'goal_fulfilled'
    | 'family_quest'
    | 'mystery_bounty'
    | 'banner';
  targetRole: 'parent' | 'kid' | 'all';
  kidId?: string;
  title: string;
  body: string;
  celebrate?: boolean;
  createdAt: number;
  fromUid?: string;
}

export interface CloudSnapshot {
  id: string;
  createdAt: number;
  label: string;
  trigger: 'manual' | 'daily' | 'pre_import' | 'pre_restore';
  summary: string;
  data: RoomData;
}

export interface RoomData {
  settings: RoomSettings;
  kidOrder: string[];
  kids: Record<string, KidProfile>;
  chores: Record<string, Chore>;
  choreClaims: Record<string, ChoreClaim>;
  rewards: Record<string, RewardItem>;
  redemptions: Record<string, RedemptionRequest>;
  requests: Record<string, KidRequest>;
  ledger: Record<string, LedgerEntry>;
  familyQuest?: FamilyQuest;
  mysteryBounty?: MysteryBounty;
}

export type KidAuthMethod = 'anonymous' | 'google' | 'pin';

export interface KidAccessConfig {
  googleEmail?: string;
  pinHash?: string;
  updatedAt?: number;
}

export interface PendingDevice {
  uid: string;
  label: string;
  email?: string;
  authMethod?: 'anonymous' | 'google';
  createdAt: number;
}

export interface ApprovedKidDevice {
  uid: string;
  kidId: string;
  label?: string;
  email?: string;
  authMethod?: KidAuthMethod;
  approvedAt?: number;
}

export interface ParentProfileRecord {
  email?: string;
  label: string;
  approvedAt: number;
}

export interface PendingParent {
  uid: string;
  email: string;
  label: string;
  createdAt: number;
}

export interface ApprovedParent {
  uid: string;
  email?: string;
  label: string;
  isOwner: boolean;
  approvedAt?: number;
}

export interface ParentAccessState {
  ownerUid: string | null;
  currentUid: string | null;
  isOwner: boolean;
  pending: PendingParent[];
  approved: ApprovedParent[];
}

export interface FcmTokenRecord {
  token: string;
  role: Role;
  kidId?: string;
  label?: string;
  updatedAt: number;
}

export interface RoomDocument {
  updatedAt: number;
  ownerUid?: string;
  parentUids?: Record<string, boolean>;
  parentProfiles?: Record<string, ParentProfileRecord>;
  pendingParents?: Record<string, Omit<PendingParent, 'uid'>>;
  data: RoomData;
  snapshots?: Record<string, CloudSnapshot>;
  alerts?: Record<string, AlertEvent>;
}

export interface SessionState {
  mode: 'firebase' | 'demo';
  roomId: string;
  role: Role;
  kidId?: string;
  ownerEmail?: string | null;
  kioskMode?: boolean;
  kioskParentUnlocked?: boolean;
}

export interface KidBalances {
  ledgerDb: number;
  heldDb: number;
  availableDb: number;
  lifetimeEarnedDb: number;
  lifetimeSpentDb: number;
  weeklyEarnedDb: number;
  weeklySpentDb: number;
  weeklyChoresCompleted: number;
  totalChoresCompleted: number;
  outstandingIouDb: number;
}

export interface RewardEligibility {
  eligible: boolean;
  reason?: string;
  missingDb: number;
  cooldownEndsAt?: number;
  remainingStock?: number;
}

export interface DeadlineEvaluation {
  hasDeadline: boolean;
  dueAtMs: number | null;
  status: 'none' | 'upcoming' | 'due_soon' | 'overdue' | 'expired';
  countdownLabel: string;
  effectiveValueDb: number;
  bonusAppliedDb: number;
  penaltyAppliedDb: number;
}
