import type {
  AlertEvent,
  ApprovedKidDevice,
  Chore,
  CloudSnapshot,
  CustomGoal,
  KidRequestType,
  LedgerEntry,
  LedgerEntryType,
  PendingDevice,
  RewardItem,
  Role,
  RoomData,
  RoomSettings,
  SessionState
} from '../types/dadbucks';

export type SyncStatus = 'live' | 'syncing' | 'offline' | 'demo' | 'error';

export interface CreateRoomInput {
  roomId: string;
  familyName: string;
  roomIcon: string;
  accentColor: string;
  timeZone: string;
  adultPassword: string;
  kids: Array<{
    name: string;
    avatar: string;
    color: string;
    password: string;
  }>;
  includeStarterPack: boolean;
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
  joinRoom(roomId: string, password: string): Promise<SessionState>;
  lockRoom(): Promise<void>;

  subscribeRoom(
    roomId: string,
    onData: (data: RoomData, alerts: AlertEvent[], snapshots: CloudSnapshot[]) => void,
    onStatus: (status: SyncStatus, message?: string) => void
  ): () => void;

  // Settings & Kids
  updateSettings(patch: Partial<RoomSettings>): Promise<void>;
  addKid(input: { name: string; avatar: string; color: string; password: string }): Promise<string>;
  updateKidProfile(kidId: string, patch: { name?: string; avatar?: string; color?: string }): Promise<void>;
  removeKid(kidId: string): Promise<void>;
  rotatePasswords(input: {
    newAdultPassword?: string;
    kidPasswords?: Record<string, string>;
  }): Promise<void>;

  // Chores
  upsertChore(chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }): Promise<string>;
  archiveChore(choreId: string, archived: boolean): Promise<void>;
  deleteChore(choreId: string): Promise<void>;
  claimBounty(choreId: string, kidId: string): Promise<void>;
  submitChore(choreId: string, kidId: string, kidNote?: string): Promise<{ autoApproved: boolean; awardedDb?: number; newBadges: string[] }>;
  resolveChoreClaim(
    claimId: string,
    action: 'approve' | 'reject',
    options?: { awardedDb?: number; feedback?: string }
  ): Promise<{ newBadges: string[] }>;
  parentDirectCompleteChore(choreId: string, kidId: string, awardedDb?: number, note?: string): Promise<{ newBadges: string[] }>;

  // Rewards & Redemptions
  upsertReward(reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }): Promise<string>;
  deleteReward(rewardId: string): Promise<void>;
  requestRedemption(rewardId: string, kidId: string, kidNote?: string): Promise<void>;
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
  resolveKidRequest(
    requestId: string,
    action: 'approve' | 'decline',
    parentNote?: string
  ): Promise<void>;

  // Kid Goals
  setKidGoal(kidId: string, input: { activeGoalId?: string | null; customGoal?: CustomGoal | null }): Promise<void>;

  // Snapshots & Backups
  saveCloudSnapshot(label: string, trigger?: CloudSnapshot['trigger']): Promise<CloudSnapshot>;
  restoreCloudSnapshot(snapshotId: string): Promise<void>;
  exportRoomJson(): Promise<string>;
  importRoomJson(jsonText: string): Promise<void>;

  // Alerts & Diagnostics
  getDiagnostics(): DiagnosticsInfo;
  syncNow?(): Promise<void>;
  enableNotifications?(role: Role, kidId?: string): Promise<{ ok: boolean; message: string }>;

  // Device Pairing (Firebase Auth parent-approved kid devices)
  subscribeDevices?(
    onUpdate: (pending: PendingDevice[], approved: ApprovedKidDevice[]) => void
  ): () => void;
  approvePendingDevice?(uid: string, kidId: string, label: string): Promise<void>;
  rejectPendingDevice?(uid: string): Promise<void>;
  revokeKidDevice?(uid: string): Promise<void>;
}
