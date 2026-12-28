import {
  STARTER_CHORES,
  STARTER_REWARDS,
  getBrowserTimeZone
} from '../data/starterTemplates';
import {
  getChoreClaimId,
  getChorePeriodKey,
  getRoomDateKey,
  getRoomWeekKey
} from '../engine/chores';
import {
  buildAddKidMutation,
  buildAddManualLedgerEntryMutation,
  buildApproveKidGoalMutation,
  buildArchiveChoreMutation,
  buildBatchApproveClaimsMutation,
  buildCancelPendingKidRequestMutation,
  buildCancelPendingRedemptionMutation,
  buildClaimBountyMutation,
  buildClaimFamilyQuestMutation,
  buildCreateKidRequestMutation,
  buildDeleteChoreMutation,
  buildDeleteLedgerEntryMutation,
  buildDeleteRewardMutation,
  buildEditLedgerEntryMutation,
  buildFulfillNamedGoalMutation,
  buildParentDirectCompleteChoreMutation,
  buildRemoveKidMutation,
  buildRequestRedemptionMutation,
  buildResolveChoreClaimMutation,
  buildResolveKidRequestMutation,
  buildResolveRedemptionMutation,
  buildRevealMysteryBountyMutation,
  buildSetFamilyQuestMutation,
  buildSetKidCosmeticsMutation,
  buildSetKidGoalMutation,
  buildSetMysteryBountyMutation,
  buildSetStreakPauseMutation,
  buildSubmitChoreMutation,
  buildUndoPendingChoreClaimMutation,
  buildUpdateKidProfileMutation,
  buildUpdateParentHandoffNoteMutation,
  buildUpdateSettingsMutation,
  buildUpsertChoreMutation,
  buildUpsertRewardMutation,
  type FamilyQuestInput,
  type MutationPlan,
  type MysteryBountyInput,
  type PhotoProofPayload
} from '../engine/mutations';
import { PHOTO_PROOF_RETENTION_MS } from '../utils/imageCompress';
import {
  defaultSettings,
  generateId,
  normalizeRoomData,
  sanitizeRoomId
} from '../engine/normalize';
import type {
  AlertEvent,
  AvatarFrameId,
  BanknoteThemeId,
  Chore,
  CloudSnapshot,
  CustomGoal,
  KidRequestType,
  KidUiMode,
  LedgerEntry,
  LedgerEntryType,
  MysteryBounty,
  RewardItem,
  RoomData,
  RoomDocument,
  RoomSettings,
  SessionState
} from '../types/dadbucks';
import type {
  CreateRoomInput,
  DiagnosticsInfo,
  RoomDataAdapter,
  SyncStatus
} from './dataAdapter';

export const DEMO_ROOM_ID = 'DEMO';
const DEMO_STORAGE_KEY = 'dadbucks_demo_room_v1';
const MAX_SNAPSHOTS = 10;
const MAX_ALERTS = 50;

type Listener = (data: RoomData, alerts: AlertEvent[], snapshots: CloudSnapshot[]) => void;

function buildSeededDemoDocument(nowMs = Date.now()): RoomDocument {
  const tz = getBrowserTimeZone();
  const today = getRoomDateKey(nowMs, tz);
  const dayMs = 86_400_000;

  const demoKidOrder = ['maya', 'leo'];
  const chores: Record<string, Chore> = {};
  const choreIds: string[] = [];
  STARTER_CHORES.forEach((tpl, idx) => {
    const id = `chore_${idx + 1}`;
    choreIds.push(id);
    const { starterKidSlot, ...choreFields } = tpl;
    const targetKidId =
      choreFields.assignmentType === 'specific'
        ? demoKidOrder[starterKidSlot ?? 0] ?? demoKidOrder[0]
        : undefined;
    chores[id] = {
      ...choreFields,
      id,
      assignedKidIds: targetKidId ? [targetKidId] : [],
      archived: false,
      createdAt: nowMs - (STARTER_CHORES.length - idx) * 60_000
    };
  });

  chores.chore_mystery_seed = {
    id: 'chore_mystery_seed',
    title: 'Board Game & Bookshelf Reset',
    description: 'Stack board games neatly and straighten books in the living room (~15 min).',
    icon: '🎲',
    valueDb: 5,
    assignmentType: 'bounty',
    assignedKidIds: [],
    scheduleType: 'once',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false,
    archived: false,
    createdAt: nowMs - 30_000
  };

  const rewards: Record<string, RewardItem> = {};
  const rewardIds: string[] = [];
  STARTER_REWARDS.forEach((tpl, idx) => {
    const id = `rew_${idx + 1}`;
    rewardIds.push(id);
    rewards[id] = {
      ...tpl,
      id,
      active: true,
      createdAt: nowMs - (STARTER_REWARDS.length - idx) * 60_000
    };
  });

  const makeBedChore = chores.chore_1;
  const makeBedPeriod = getChorePeriodKey(makeBedChore, nowMs, tz);
  const mayaClaimId = getChoreClaimId(makeBedChore, makeBedPeriod, 'maya');

  const data: RoomData = {
    settings: defaultSettings({
      familyName: 'Demo Family',
      roomIcon: '💵',
      accentColor: '#10b981',
      timeZone: tz,
      bannerText: 'Double bonus weekend: keep your streak alive!',
      bannerIcon: '🎉',
      bannerStyle: 'emerald'
    }),
    kidOrder: ['maya', 'leo'],
    kids: {
      maya: {
        id: 'maya',
        name: 'Maya',
        avatar: '🦊',
        color: '#10b981',
        uiMode: 'standard',
        activeGoalId: 'rew_6', // Ice Cream Trip with Dad (30 DB)
        streakCurrent: 4,
        streakBest: 6,
        streakShields: 1,
        streakShieldLastMilestone: 0,
        lastChoreDate: getRoomDateKey(nowMs - dayMs, tz),
        badges: {
          first_chore: nowMs - 6 * dayMs,
          streak_3: nowMs - 2 * dayMs,
          early_bird: nowMs - 3 * dayMs
        }
      },
      leo: {
        id: 'leo',
        name: 'Leo',
        avatar: '🦖',
        color: '#38bdf8',
        uiMode: 'junior',
        activeGoalId: 'rew_5', // Pick Friday Dinner (25 DB)
        streakCurrent: 2,
        streakBest: 3,
        streakShields: 0,
        streakShieldLastMilestone: 0,
        lastChoreDate: getRoomDateKey(nowMs - dayMs, tz),
        badges: {
          first_chore: nowMs - 5 * dayMs,
          bounty_hunter: nowMs - 2 * dayMs
        }
      }
    },
    chores,
    choreClaims: {
      [mayaClaimId]: {
        id: mayaClaimId,
        choreId: makeBedChore.id,
        periodKey: makeBedPeriod,
        kidId: 'maya',
        status: 'pending_approval',
        kidNote: 'Tucked in the corners and picked up my desk too!',
        completedSteps: makeBedChore.checklist ? makeBedChore.checklist.map(() => true) : undefined,
        submittedAt: nowMs - 15 * 60_000
      }
    },
    rewards,
    redemptions: {
      red_seed_1: {
        id: 'red_seed_1',
        rewardId: 'rew_1',
        rewardTitle: rewards.rew_1.title,
        rewardIcon: rewards.rew_1.icon,
        category: rewards.rew_1.category,
        kidId: 'leo',
        costDb: rewards.rew_1.costDb,
        kidNote: 'Can I use it after dinner?',
        status: 'pending',
        createdAt: nowMs - 40 * 60_000
      }
    },
    requests: {},
    familyQuest: {
      id: 'quest_seed_1',
      weekKey: getRoomWeekKey(nowMs, tz),
      title: '12 Family Chores Together',
      icon: '🍕',
      metric: 'chores_completed',
      targetCount: 12,
      rewardLabel: 'Family Pizza & Movie Night',
      bonusDbPerKid: 5,
      createdAt: nowMs - dayMs
    },
    mysteryBounty: {
      id: 'mystery_seed_1',
      weekKey: getRoomWeekKey(nowMs, tz),
      title: 'Board Game & Bookshelf Reset',
      description: 'Stack board games neatly and straighten books in the living room (~15 min).',
      icon: '🎲',
      valueDb: 5,
      choreId: 'chore_mystery_seed',
      createdAt: nowMs - 30_000
    },
    ledger: {
      tx_seed_1: {
        id: 'tx_seed_1',
        kidId: 'maya',
        type: 'chore_earned',
        amountDb: 10,
        note: 'Deep Clean Bedroom',
        createdAt: nowMs - 3 * dayMs,
        createdBy: 'parent'
      },
      tx_seed_2: {
        id: 'tx_seed_2',
        kidId: 'maya',
        type: 'bonus',
        amountDb: 5,
        note: 'Helped Leo with reading',
        createdAt: nowMs - 2 * dayMs,
        createdBy: 'parent'
      },
      tx_seed_3: {
        id: 'tx_seed_3',
        kidId: 'maya',
        type: 'chore_earned',
        amountDb: 5,
        note: 'Empty the Dishwasher',
        createdAt: nowMs - dayMs,
        createdBy: 'parent'
      },
      tx_seed_4: {
        id: 'tx_seed_4',
        kidId: 'leo',
        type: 'chore_earned',
        amountDb: 6,
        note: 'Take Out Trash & Recycling',
        createdAt: nowMs - 2 * dayMs,
        createdBy: 'parent'
      },
      tx_seed_5: {
        id: 'tx_seed_5',
        kidId: 'leo',
        type: 'gift',
        amountDb: 12,
        note: 'Awesome report card!',
        createdAt: nowMs - dayMs,
        createdBy: 'parent'
      },
      tx_seed_6: {
        id: 'tx_seed_6',
        kidId: 'leo',
        type: 'chore_earned',
        amountDb: 4,
        note: 'Homework Before Dinner',
        createdAt: nowMs - 5 * 3_600_000,
        createdBy: 'parent'
      }
    }
  };

  const snap: CloudSnapshot = {
    id: 'snap_seed_1',
    createdAt: nowMs - dayMs,
    label: `Daily Auto-Save (${today})`,
    trigger: 'daily',
    summary: `2 kids · ${choreIds.length} chores · ${rewardIds.length} rewards`,
    data: structuredClone(data)
  };

  return {
    updatedAt: nowMs,
    data,
    snapshots: { [snap.id]: snap },
    alerts: {
      alert_seed_1: {
        id: 'alert_seed_1',
        type: 'chore_submitted',
        targetRole: 'parent',
        kidId: 'maya',
        title: `Maya finished ${makeBedChore.title}`,
        body: 'Waiting for approval in your queue.',
        createdAt: nowMs - 15 * 60_000
      },
      alert_seed_2: {
        id: 'alert_seed_2',
        type: 'redemption_requested',
        targetRole: 'parent',
        kidId: 'leo',
        title: `Leo requested ${rewards.rew_1.title}`,
        body: `${rewards.rew_1.costDb} DB reserved pending approval.`,
        createdAt: nowMs - 40 * 60_000
      }
    }
  };
}

export class LocalDemoAdapter implements RoomDataAdapter {
  readonly mode = 'demo' as const;
  private doc: RoomDocument;
  private listeners = new Set<Listener>();
  private persistToStorage: boolean;

  constructor(options?: { persistToStorage?: boolean; initialDoc?: RoomDocument }) {
    this.persistToStorage = options?.persistToStorage ?? true;
    this.doc = options?.initialDoc ?? this.loadOrSeed();
  }

  private loadOrSeed(): RoomDocument {
    if (this.persistToStorage && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(DEMO_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as RoomDocument;
          if (parsed && parsed.data) {
            return {
              ...parsed,
              data: normalizeRoomData(parsed.data),
              snapshots: parsed.snapshots ?? {},
              alerts: parsed.alerts ?? {}
            };
          }
        }
      } catch {
        // ignore corrupt demo cache
      }
    }
    const seeded = buildSeededDemoDocument();
    this.persist(seeded);
    return seeded;
  }

  private persist(next: RoomDocument): void {
    this.doc = next;
    if (this.persistToStorage && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
    }
  }

  private emit(): void {
    const data = normalizeRoomData(structuredClone(this.doc.data));
    const alerts = Object.values(this.doc.alerts ?? {}).sort((a, b) => b.createdAt - a.createdAt);
    const snapshots = Object.values(this.doc.snapshots ?? {}).sort((a, b) => b.createdAt - a.createdAt);
    for (const cb of this.listeners) {
      cb(data, alerts, snapshots);
    }
  }

  private commitPlan<T>(plan: MutationPlan<T>): T {
    const alerts = { ...(this.doc.alerts ?? {}) };
    if (plan.alert) {
      const id = generateId('alert');
      alerts[id] = { ...plan.alert, id, createdAt: Date.now() };
      const sorted = Object.values(alerts).sort((a, b) => b.createdAt - a.createdAt);
      for (const stale of sorted.slice(MAX_ALERTS)) delete alerts[stale.id];
    }
    this.persist({ ...this.doc, updatedAt: Date.now(), data: plan.nextData, alerts });
    this.emit();
    return plan.result;
  }

  resetDemo(): void {
    const fresh = buildSeededDemoDocument();
    this.persist(fresh);
    this.emit();
  }

  getDocSnapshot(): RoomDocument {
    return structuredClone(this.doc);
  }

  async createRoom(input: CreateRoomInput): Promise<SessionState> {
    if (input.kids.length === 0) throw new Error('Add at least one child profile.');
    const kids: RoomData['kids'] = {};
    const kidOrder: string[] = [];
    for (const k of input.kids) {
      const id = generateId('kid');
      kidOrder.push(id);
      kids[id] = {
        id,
        name: k.name.trim(),
        avatar: k.avatar,
        color: k.color,
        streakCurrent: 0,
        streakBest: 0,
        streakShields: 0,
        streakShieldLastMilestone: 0,
        badges: {}
      };
    }
    const data = normalizeRoomData({
      settings: defaultSettings({
        familyName: input.familyName,
        roomIcon: input.roomIcon,
        accentColor: input.accentColor,
        timeZone: input.timeZone
      }),
      kidOrder,
      kids
    });
    this.persist({
      updatedAt: Date.now(),
      data,
      snapshots: {},
      alerts: {}
    });
    this.emit();
    return { mode: 'demo', roomId: sanitizeRoomId(input.roomId) || DEMO_ROOM_ID, role: 'parent' };
  }

  async lockRoom(): Promise<void> {
    // Demo session simply clears in App state.
  }

  subscribeRoom(
    _roomId: string,
    onData: Listener,
    onStatus: (status: SyncStatus, message?: string) => void
  ): () => void {
    this.listeners.add(onData);
    onStatus('demo', 'Interactive Demo Mode (saved locally)');
    const data = normalizeRoomData(structuredClone(this.doc.data));
    const alerts = Object.values(this.doc.alerts ?? {}).sort((a, b) => b.createdAt - a.createdAt);
    const snapshots = Object.values(this.doc.snapshots ?? {}).sort((a, b) => b.createdAt - a.createdAt);
    onData(data, alerts, snapshots);
    return () => {
      this.listeners.delete(onData);
    };
  }

  async updateSettings(patch: Partial<RoomSettings>): Promise<void> {
    this.commitPlan(buildUpdateSettingsMutation(this.doc.data, patch));
  }

  async setStreakPause(active: boolean, reason?: string): Promise<void> {
    this.commitPlan(buildSetStreakPauseMutation(this.doc.data, active, reason));
  }

  async updateParentHandoffNote(note: string): Promise<void> {
    this.commitPlan(
      buildUpdateParentHandoffNoteMutation(this.doc.data, note, { label: 'Parent (Demo)' })
    );
  }

  async addKid(input: { name: string; avatar: string; color: string }): Promise<string> {
    return this.commitPlan(buildAddKidMutation(this.doc.data, input));
  }

  async updateKidProfile(
    kidId: string,
    patch: { name?: string; avatar?: string; color?: string; uiMode?: KidUiMode }
  ): Promise<void> {
    this.commitPlan(buildUpdateKidProfileMutation(this.doc.data, kidId, patch));
  }

  async removeKid(kidId: string): Promise<void> {
    this.commitPlan(buildRemoveKidMutation(this.doc.data, kidId));
  }

  async upsertChore(
    chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    return this.commitPlan(buildUpsertChoreMutation(this.doc.data, chore));
  }

  async archiveChore(choreId: string, archived: boolean): Promise<void> {
    this.commitPlan(buildArchiveChoreMutation(this.doc.data, choreId, archived));
  }

  async deleteChore(choreId: string): Promise<void> {
    this.commitPlan(buildDeleteChoreMutation(this.doc.data, choreId));
  }

  async claimBounty(choreId: string, kidId: string): Promise<void> {
    this.commitPlan(buildClaimBountyMutation(this.doc.data, choreId, kidId));
  }

  async submitChore(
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
  }> {
    return this.commitPlan(
      buildSubmitChoreMutation(
        this.doc.data,
        choreId,
        kidId,
        kidNote,
        completedSteps,
        Date.now(),
        photoProof
      )
    );
  }

  async uploadChoreProofPhoto(
    _choreId: string,
    _kidId: string,
    _blob: Blob,
    dataUrl: string
  ): Promise<PhotoProofPayload> {
    return {
      photoUrl: dataUrl,
      photoExpiresAt: Date.now() + PHOTO_PROOF_RETENTION_MS
    };
  }

  async resolveChoreClaim(
    claimId: string,
    action: 'approve' | 'reject',
    options?: { awardedDb?: number; feedback?: string }
  ): Promise<{ newBadges: string[] }> {
    return this.commitPlan(
      buildResolveChoreClaimMutation(this.doc.data, claimId, action, options, Date.now(), {
        label: 'Parent (Demo)'
      })
    );
  }

  async batchApproveClaims(
    claimIds: string[]
  ): Promise<{ approvedCount: number; totalDb: number; newBadgesCount: number }> {
    return this.commitPlan(
      buildBatchApproveClaimsMutation(this.doc.data, claimIds, { label: 'Parent (Demo)' })
    );
  }

  async undoPendingChoreClaim(claimId: string, kidId: string): Promise<void> {
    this.commitPlan(buildUndoPendingChoreClaimMutation(this.doc.data, claimId, kidId));
  }

  async parentDirectCompleteChore(
    choreId: string,
    kidId: string,
    awardedDb?: number,
    note?: string
  ): Promise<{ newBadges: string[] }> {
    return this.commitPlan(
      buildParentDirectCompleteChoreMutation(
        this.doc.data,
        choreId,
        kidId,
        awardedDb,
        note,
        Date.now(),
        { label: 'Parent (Demo)' }
      )
    );
  }

  async upsertReward(
    reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    return this.commitPlan(buildUpsertRewardMutation(this.doc.data, reward));
  }

  async deleteReward(rewardId: string): Promise<void> {
    this.commitPlan(buildDeleteRewardMutation(this.doc.data, rewardId));
  }

  async requestRedemption(rewardId: string, kidId: string, kidNote?: string): Promise<void> {
    this.commitPlan(buildRequestRedemptionMutation(this.doc.data, rewardId, kidId, kidNote));
  }

  async cancelPendingRedemption(redemptionId: string, kidId: string): Promise<void> {
    this.commitPlan(buildCancelPendingRedemptionMutation(this.doc.data, redemptionId, kidId));
  }

  async resolveRedemption(
    redemptionId: string,
    action: 'approve' | 'fulfill' | 'decline',
    parentNote?: string
  ): Promise<void> {
    this.commitPlan(
      buildResolveRedemptionMutation(
        this.doc.data,
        redemptionId,
        action,
        parentNote,
        Date.now(),
        { label: 'Parent (Demo)' }
      )
    );
  }

  async addManualLedgerEntry(input: {
    kidId: string;
    type: Extract<LedgerEntryType, 'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'>;
    amountDb: number;
    note: string;
  }): Promise<void> {
    this.commitPlan(
      buildAddManualLedgerEntryMutation(this.doc.data, input, Date.now(), {
        label: 'Parent (Demo)'
      })
    );
  }

  async editLedgerEntry(
    entryId: string,
    patch: Partial<Pick<LedgerEntry, 'type' | 'amountDb' | 'note'>>
  ): Promise<void> {
    this.commitPlan(buildEditLedgerEntryMutation(this.doc.data, entryId, patch));
  }

  async deleteLedgerEntry(entryId: string): Promise<void> {
    this.commitPlan(buildDeleteLedgerEntryMutation(this.doc.data, entryId));
  }

  async createKidRequest(input: {
    type: KidRequestType;
    fromKidId: string;
    toKidId?: string;
    amountDb: number;
    note: string;
  }): Promise<void> {
    this.commitPlan(buildCreateKidRequestMutation(this.doc.data, input));
  }

  async cancelPendingKidRequest(requestId: string, kidId: string): Promise<void> {
    this.commitPlan(buildCancelPendingKidRequestMutation(this.doc.data, requestId, kidId));
  }

  async resolveKidRequest(
    requestId: string,
    action: 'approve' | 'decline',
    parentNote?: string
  ): Promise<void> {
    this.commitPlan(
      buildResolveKidRequestMutation(this.doc.data, requestId, action, parentNote, Date.now(), {
        label: 'Parent (Demo)'
      })
    );
  }

  async setKidGoal(
    kidId: string,
    input: { activeGoalId?: string | null; customGoal?: CustomGoal | null }
  ): Promise<void> {
    this.commitPlan(buildSetKidGoalMutation(this.doc.data, kidId, input));
  }

  async approveKidGoal(
    kidId: string,
    options: { targetDb?: number; parentMatchPct?: number }
  ): Promise<void> {
    this.commitPlan(
      buildApproveKidGoalMutation(this.doc.data, kidId, options, Date.now(), {
        label: 'Parent (Demo)'
      })
    );
  }

  async fulfillNamedGoal(
    kidId: string
  ): Promise<{ matchDb: number; kidShareDb: number; newBadges: string[] }> {
    return this.commitPlan(
      buildFulfillNamedGoalMutation(this.doc.data, kidId, Date.now(), {
        label: 'Parent (Demo)'
      })
    );
  }

  async setFamilyQuest(quest: FamilyQuestInput | null): Promise<void> {
    this.commitPlan(buildSetFamilyQuestMutation(this.doc.data, quest));
  }

  async claimFamilyQuest(): Promise<{ bonusDbPerKid: number; rewardedKids: number }> {
    return this.commitPlan(
      buildClaimFamilyQuestMutation(this.doc.data, Date.now(), {
        label: 'Parent (Demo)'
      })
    );
  }

  async setMysteryBounty(bounty: MysteryBountyInput | null): Promise<void> {
    this.commitPlan(buildSetMysteryBountyMutation(this.doc.data, bounty));
  }

  async revealMysteryBounty(kidId: string): Promise<MysteryBounty> {
    return this.commitPlan(buildRevealMysteryBountyMutation(this.doc.data, kidId));
  }

  async setKidCosmetics(
    kidId: string,
    patch: { banknoteTheme?: BanknoteThemeId; avatarFrame?: AvatarFrameId }
  ): Promise<void> {
    this.commitPlan(buildSetKidCosmeticsMutation(this.doc.data, kidId, patch));
  }

  async saveCloudSnapshot(
    label: string,
    trigger: CloudSnapshot['trigger'] = 'manual'
  ): Promise<CloudSnapshot> {
    const id = generateId('snap');
    const d = this.doc.data;
    const snap: CloudSnapshot = {
      id,
      createdAt: Date.now(),
      label: label.trim() || 'Snapshot',
      trigger,
      summary: `${d.kidOrder.length} kids · ${Object.keys(d.chores).length} chores · ${Object.keys(d.rewards).length} rewards`,
      data: structuredClone(d)
    };
    const snapshots = { ...(this.doc.snapshots ?? {}), [id]: snap };
    const sorted = Object.values(snapshots).sort((a, b) => b.createdAt - a.createdAt);
    for (const stale of sorted.slice(MAX_SNAPSHOTS)) delete snapshots[stale.id];
    this.persist({ ...this.doc, snapshots });
    this.emit();
    return snap;
  }

  async restoreCloudSnapshot(snapshotId: string): Promise<void> {
    const target = this.doc.snapshots?.[snapshotId];
    if (!target) throw new Error('Snapshot not found.');
    await this.saveCloudSnapshot('Before Restore Safety Backup', 'pre_restore');
    this.persist({
      ...this.doc,
      updatedAt: Date.now(),
      data: normalizeRoomData(structuredClone(target.data))
    });
    this.emit();
  }

  async exportRoomJson(): Promise<string> {
    return JSON.stringify(
      {
        app: 'dadbucks',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: this.doc.data
      },
      null,
      2
    );
  }

  async importRoomJson(jsonText: string): Promise<void> {
    const parsed = JSON.parse(jsonText) as { data?: RoomData } & Partial<RoomData>;
    const rawData = parsed.data ?? parsed;
    if (!rawData || typeof rawData !== 'object' || !rawData.kids) {
      throw new Error('Invalid Dadbucks backup JSON.');
    }
    await this.saveCloudSnapshot('Before JSON Import Backup', 'pre_import');
    this.persist({
      ...this.doc,
      updatedAt: Date.now(),
      data: normalizeRoomData(rawData)
    });
    this.emit();
  }

  getDiagnostics(): DiagnosticsInfo {
    return {
      mode: 'demo',
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      appCheck: 'disabled',
      auth: 'ok',
      uid: 'demo-local',
      pendingQueueCount: 0,
      lastError: null
    };
  }
}
