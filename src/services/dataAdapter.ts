import type {
  AlertEvent,
  ApprovedKidDevice,
  AvatarFrameId,
  BanknoteThemeId,
  Chore,
  CloudSnapshot,
  CustomGoal,
  KidAccessConfig,
  KidRequestType,
  KidUiMode,
  LedgerEntry,
  LedgerEntryType,
  MysteryBounty,
  ParentAccessState,
  PendingDevice,
  RewardItem,
  Role,
  RoomData,
  RoomSettings,
  SessionState
} from '../types/dadbucks';
import type { MysteryBountyInput, PhotoProofPayload } from '../engine/mutations';

export type SyncStatus = 'live' | 'syncing' | 'offline' | 'demo' | 'error';

export interface CreateRoomInput {
  roomId: string;
  familyName: string;
  roomIcon: string;
  accentColor: string;
  timeZone: string;
  kids: Array<{
    name: string;
    avatar: string;
    color: string;
    uiMode?: KidUiMode;
  }>;
  includeStarterPack: boolean;
  includeStarterQuest?: boolean;
}

export interface DiagnosticsInfo {
  mode: 'firebase' | 'demo';
  online: boolean;
  appCheck: 'disabled' | 'init' | 'ok' | 'error';
  auth: 'init' | 'ok' | 'signed-out' | 'error';
  uid?: string | null;
  pendingQueueCount: number;
  lastError?: string | null;
}

export interface RoomDataAdapter {
  readonly mode: 'firebase' | 'demo';

  createRoom(input: CreateRoomInput): Promise<SessionState>;
  lockRoom(): Promise<void>;

  subscribeRoom(
    roomId: string,
    onData: (data: RoomData, alerts: AlertEvent[], snapshots: CloudSnapshot[]) => void,
    onStatus: (status: SyncStatus, message?: string) => void
  ): () => void;

  // Settings & Kids
  updateSettings(patch: Partial<RoomSettings>): Promise<void>;
  setStreakPause(active: boolean, reason?: string): Promise<void>;
  updateParentHandoffNote(note: string): Promise<void>;
  addKid(input: { name: string; avatar: string; color: string }): Promise<string>;
  updateKidProfile(
    kidId: string,
    patch: { name?: string; avatar?: string; color?: string; uiMode?: KidUiMode }
  ): Promise<void>;
  removeKid(kidId: string): Promise<void>;

  // Chores
  upsertChore(chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }): Promise<string>;
  archiveChore(choreId: string, archived: boolean): Promise<void>;
  deleteChore(choreId: string): Promise<void>;
  claimBounty(choreId: string, kidId: string): Promise<void>;
  submitChore(
    choreId: string,
    kidId: string,
    kidNote?: string,
    completedSteps?: boolean[],
    photoProof?: PhotoProofPayload
  ): Promise<{
    autoApproved: boolean;
    awardedDb?: number;
    newBadges: string[];
    shieldUsed?: boolean;
    shieldEarned?: boolean;
  }>;
  uploadChoreProofPhoto?(
    choreId: string,
    kidId: string,
    blob: Blob,
    dataUrl: string
  ): Promise<PhotoProofPayload>;
  resolveChoreClaim(
    claimId: string,
    action: 'approve' | 'reject',
    options?: { awardedDb?: number; feedback?: string }
  ): Promise<{ newBadges: string[] }>;
  batchApproveClaims(
    claimIds: string[]
  ): Promise<{ approvedCount: number; totalDb: number; newBadgesCount: number }>;
  undoPendingChoreClaim(claimId: string, kidId: string): Promise<void>;
  parentDirectCompleteChore(choreId: string, kidId: string, awardedDb?: number, note?: string): Promise<{ newBadges: string[] }>;

  // Rewards & Redemptions
  upsertReward(reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }): Promise<string>;
  deleteReward(rewardId: string): Promise<void>;
  requestRedemption(rewardId: string, kidId: string, kidNote?: string): Promise<void>;
  cancelPendingRedemption(redemptionId: string, kidId: string): Promise<void>;
  resolveRedemption(
    redemptionId: string,
    action: 'approve' | 'fulfill' | 'decline',
    parentNote?: string
  ): Promise<void>;

  // Manual Ledger Entries
  addManualLedgerEntry(input: {
    kidId: string;
    type: Extract<LedgerEntryType, 'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'>;
    amountDb: number;
    note: string;
  }): Promise<void>;
  editLedgerEntry(entryId: string, patch: Partial<Pick<LedgerEntry, 'type' | 'amountDb' | 'note'>>): Promise<void>;
  deleteLedgerEntry(entryId: string): Promise<void>;

  // Kid Transfers & IOUs
  createKidRequest(input: {
    type: KidRequestType;
    fromKidId: string;
    toKidId?: string;
    amountDb: number;
    note: string;
  }): Promise<void>;
  cancelPendingKidRequest(requestId: string, kidId: string): Promise<void>;
  resolveKidRequest(
    requestId: string,
    action: 'approve' | 'decline',
    parentNote?: string
  ): Promise<void>;

  // Kid Goals & Family Quests
  setKidGoal(kidId: string, input: { activeGoalId?: string | null; customGoal?: CustomGoal | null }): Promise<void>;
  approveKidGoal(kidId: string, options: { targetDb?: number; parentMatchPct?: number }): Promise<void>;
  fulfillNamedGoal(kidId: string): Promise<{ matchDb: number; kidShareDb: number; newBadges: string[] }>;
  setFamilyQuest(
    quest: {
      title: string;
      icon: string;
      metric: 'chores_completed' | 'db_earned';
      targetCount: number;
      rewardLabel: string;
      bonusDbPerKid?: number;
    } | null
  ): Promise<void>;
  claimFamilyQuest(): Promise<{ bonusDbPerKid: number; rewardedKids: number }>;
  setMysteryBounty(bounty: MysteryBountyInput | null): Promise<void>;
  revealMysteryBounty(kidId: string): Promise<MysteryBounty>;
  setKidCosmetics(
    kidId: string,
    patch: { banknoteTheme?: BanknoteThemeId; avatarFrame?: AvatarFrameId }
  ): Promise<void>;

  // Snapshots & Backups
  saveCloudSnapshot(label: string, trigger?: CloudSnapshot['trigger']): Promise<CloudSnapshot>;
  restoreCloudSnapshot(snapshotId: string): Promise<void>;
  exportRoomJson(): Promise<string>;
  importRoomJson(jsonText: string): Promise<void>;

  // Alerts, Background Push (FCM) & Diagnostics
  getDiagnostics(): DiagnosticsInfo;
  enableBackgroundPush?(vapidKey: string, role: Role, kidId?: string): Promise<string>;
  disableBackgroundPush?(): Promise<void>;
  syncNow?(): Promise<{ synced: number; failed: Array<{ id: string; error: string }> } | void>;
  listQueuedMutations?(): Promise<
    Array<{ id: string; createdAt: number; summary: string; lastError?: string }>
  >;
  discardQueuedMutation?(id: string): Promise<void>;

  // Device Pairing (Firebase Auth parent-approved kid devices)
  subscribeDevices?(
    onUpdate: (pending: PendingDevice[], approved: ApprovedKidDevice[]) => void
  ): () => void;
  approvePendingDevice?(
    uid: string,
    kidId: string,
    label: string,
    meta?: { email?: string; authMethod?: 'anonymous' | 'google' }
  ): Promise<void>;
  rejectPendingDevice?(uid: string): Promise<void>;
  revokeKidDevice?(uid: string): Promise<void>;

  // Per-kid persistent login config (Google email pre-link + 4-digit PIN)
  subscribeKidAccess?(onUpdate: (access: Record<string, KidAccessConfig>) => void): () => void;
  setKidAccessConfig?(
    kidId: string,
    patch: { googleEmail?: string | null; pin?: string | null }
  ): Promise<void>;

  // Co-Parent Access (Firebase Auth owner-approved co-parents)
  subscribeParents?(onUpdate: (state: ParentAccessState) => void): () => void;
  approvePendingParent?(uid: string, label: string, email?: string): Promise<void>;
  rejectPendingParent?(uid: string): Promise<void>;
  revokeCoParent?(uid: string): Promise<void>;
}
