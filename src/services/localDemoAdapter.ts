import {
  STARTER_CHORES,
  STARTER_REWARDS,
  getBrowserTimeZone
} from '../data/starterTemplates';
import { checkRewardEligibility, computeKidBalances } from '../engine/balances';
import {
  evaluateDeadline,
  getChoreClaimId,
  getChorePeriodKey,
  getRoomDateKey
} from '../engine/chores';
import {
  createPasswordRecord,
  validateUniquePasswords,
  verifyPassword
} from '../engine/crypto';
import { computeUpdatedStreak, evaluateNewBadges } from '../engine/gamification';
import {
  defaultSettings,
  generateId,
  normalizeRoomData,
  sanitizeRoomId
} from '../engine/normalize';
import type {
  AlertEvent,
  Chore,
  CloudSnapshot,
  CustomGoal,
  KidRequestType,
  LedgerEntry,
  LedgerEntryType,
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
const MAX_ALERTS = 40;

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
        activeGoalId: 'rew_6', // Ice Cream Trip with Dad (30 DB)
        streakCurrent: 4,
        streakBest: 6,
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
        activeGoalId: 'rew_5', // Pick Friday Dinner (25 DB)
        streakCurrent: 2,
        streakBest: 3,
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
    auth: {
      adultSalt: 'demo',
      adultHash: 'demo-parent',
      adultKdf: 'pbkdf2',
      kids: {
        maya: { salt: 'demo', hash: 'demo-maya', kdf: 'pbkdf2' },
        leo: { salt: 'demo', hash: 'demo-leo', kdf: 'pbkdf2' }
      }
    },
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

  private commit(mutate: (data: RoomData) => void, alert?: Omit<AlertEvent, 'id' | 'createdAt'>): void {
    const data = normalizeRoomData(structuredClone(this.doc.data));
    mutate(data);
    const alerts = { ...(this.doc.alerts ?? {}) };
    if (alert) {
      const id = generateId('alert');
      alerts[id] = { ...alert, id, createdAt: Date.now() };
      const sorted = Object.values(alerts).sort((a, b) => b.createdAt - a.createdAt);
      for (const stale of sorted.slice(MAX_ALERTS)) delete alerts[stale.id];
    }
    this.persist({ ...this.doc, updatedAt: Date.now(), data, alerts });
    this.emit();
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
    const check = validateUniquePasswords(
      input.adultPassword,
      input.kids.map((k) => ({ name: k.name, password: k.password }))
    );
    if (!check.valid) throw new Error(check.error);
    const adultRec = await createPasswordRecord(input.adultPassword);
    const kidAuth: RoomDocument['auth']['kids'] = {};
    const kids: RoomData['kids'] = {};
    const kidOrder: string[] = [];
    for (const k of input.kids) {
      const id = generateId('kid');
      kidOrder.push(id);
      kids[id] = { id, name: k.name.trim(), avatar: k.avatar, color: k.color, streakCurrent: 0, streakBest: 0, badges: {} };
      kidAuth[id] = await createPasswordRecord(k.password);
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
      auth: { adultSalt: adultRec.salt, adultHash: adultRec.hash, adultKdf: 'pbkdf2', kids: kidAuth },
      data,
      snapshots: {},
      alerts: {}
    });
    this.emit();
    return { mode: 'demo', roomId: sanitizeRoomId(input.roomId) || DEMO_ROOM_ID, role: 'parent' };
  }

  async joinRoom(roomId: string, password: string): Promise<SessionState> {
    if (sanitizeRoomId(roomId) === DEMO_ROOM_ID) {
      return { mode: 'demo', roomId: DEMO_ROOM_ID, role: 'parent' };
    }
    if (
      await verifyPassword(password, {
        salt: this.doc.auth.adultSalt,
        hash: this.doc.auth.adultHash
      })
    ) {
      return { mode: 'demo', roomId: sanitizeRoomId(roomId), role: 'parent' };
    }
    for (const [kidId, rec] of Object.entries(this.doc.auth.kids)) {
      if (await verifyPassword(password, rec)) {
        return { mode: 'demo', roomId: sanitizeRoomId(roomId), role: 'kid', kidId };
      }
    }
    throw new Error('Incorrect password.');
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
    this.commit((data) => {
      data.settings = { ...data.settings, ...patch };
    });
  }

  async addKid(input: { name: string; avatar: string; color: string; password: string }): Promise<string> {
    const id = generateId('kid');
    const rec = await createPasswordRecord(input.password);
    this.doc.auth.kids[id] = rec;
    this.commit((data) => {
      data.kids[id] = {
        id,
        name: input.name.trim(),
        avatar: input.avatar,
        color: input.color,
        streakCurrent: 0,
        streakBest: 0,
        badges: {}
      };
      data.kidOrder.push(id);
    });
    return id;
  }

  async updateKidProfile(
    kidId: string,
    patch: { name?: string; avatar?: string; color?: string }
  ): Promise<void> {
    this.commit((data) => {
      const kid = data.kids[kidId];
      if (!kid) return;
      if (patch.name !== undefined) kid.name = patch.name.trim();
      if (patch.avatar !== undefined) kid.avatar = patch.avatar;
      if (patch.color !== undefined) kid.color = patch.color;
    });
  }

  async removeKid(kidId: string): Promise<void> {
    delete this.doc.auth.kids[kidId];
    this.commit((data) => {
      delete data.kids[kidId];
      data.kidOrder = data.kidOrder.filter((id) => id !== kidId);
    });
  }

  async rotatePasswords(input: {
    newAdultPassword?: string;
    kidPasswords?: Record<string, string>;
  }): Promise<void> {
    if (input.newAdultPassword) {
      const rec = await createPasswordRecord(input.newAdultPassword);
      this.doc.auth.adultSalt = rec.salt;
      this.doc.auth.adultHash = rec.hash;
      this.doc.auth.adultKdf = 'pbkdf2';
    }
    if (input.kidPasswords) {
      for (const [kidId, pw] of Object.entries(input.kidPasswords)) {
        if (!pw) continue;
        this.doc.auth.kids[kidId] = await createPasswordRecord(pw);
      }
    }
    this.persist({ ...this.doc, updatedAt: Date.now() });
  }

  async upsertChore(
    chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    const id = chore.id || generateId('chore');
    this.commit((data) => {
      data.chores[id] = {
        ...chore,
        id,
        valueDb: Math.max(1, Math.round(chore.valueDb)),
        onTimeBonusDb: Math.max(0, Math.round(chore.onTimeBonusDb ?? 0)),
        latePenaltyDb: Math.max(0, Math.round(chore.latePenaltyDb ?? 0)),
        createdAt: chore.createdAt ?? data.chores[id]?.createdAt ?? Date.now()
      };
    });
    return id;
  }

  async archiveChore(choreId: string, archived: boolean): Promise<void> {
    this.commit((data) => {
      if (data.chores[choreId]) data.chores[choreId].archived = archived;
    });
  }

  async deleteChore(choreId: string): Promise<void> {
    this.commit((data) => {
      delete data.chores[choreId];
    });
  }

  async claimBounty(choreId: string, kidId: string): Promise<void> {
    const nowMs = Date.now();
    const tz = this.doc.data.settings.timeZone;
    const chore = this.doc.data.chores[choreId];
    if (!chore || chore.assignmentType !== 'bounty') throw new Error('Bounty not found.');
    const periodKey = getChorePeriodKey(chore, nowMs, tz);
    const claimId = getChoreClaimId(chore, periodKey, kidId);
    const existing = this.doc.data.choreClaims[claimId];
    if (existing && existing.status !== 'rejected' && existing.kidId !== kidId) {
      throw new Error('This bounty was already claimed by a sibling.');
    }
    const kidName = this.doc.data.kids[kidId]?.name ?? 'Kid';
    this.commit(
      (data) => {
        data.choreClaims[claimId] = {
          id: claimId,
          choreId,
          periodKey,
          kidId,
          status: 'claimed',
          claimedAt: nowMs
        };
      },
      {
        type: 'bounty_claimed',
        targetRole: 'parent',
        kidId,
        title: `${kidName} claimed ${chore.title}`,
        body: `${chore.valueDb} DB bounty is in progress.`
      }
    );
  }

  async submitChore(
    choreId: string,
    kidId: string,
    kidNote?: string
  ): Promise<{ autoApproved: boolean; awardedDb?: number; newBadges: string[] }> {
    const nowMs = Date.now();
    const tz = this.doc.data.settings.timeZone;
    const chore = this.doc.data.chores[choreId];
    if (!chore) throw new Error('Chore not found.');
    const periodKey = getChorePeriodKey(chore, nowMs, tz);
    const claimId = getChoreClaimId(chore, periodKey, kidId);
    const deadline = evaluateDeadline(chore, nowMs, tz);
    if (deadline.status === 'expired') {
      throw new Error('This hard-deadline chore has expired.');
    }
    const kidName = this.doc.data.kids[kidId]?.name ?? 'Kid';
    const wasOnTime = deadline.hasDeadline && (deadline.status === 'upcoming' || deadline.status === 'due_soon');
    let newBadges: string[] = [];

    if (chore.autoApprove) {
      const awardedDb = deadline.effectiveValueDb;
      this.commit(
        (data) => {
          data.choreClaims[claimId] = {
            id: claimId,
            choreId,
            periodKey,
            kidId,
            status: 'approved',
            kidNote: kidNote?.trim() || undefined,
            submittedAt: nowMs,
            resolvedAt: nowMs,
            awardedDb,
            wasOnTime
          };
          const txId = generateId('tx');
          data.ledger[txId] = {
            id: txId,
            kidId,
            type: 'chore_earned',
            amountDb: awardedDb,
            note: chore.title,
            relatedId: claimId,
            createdAt: nowMs,
            createdBy: 'auto'
          };
          const kid = data.kids[kidId];
          if (kid) {
            const streak = computeUpdatedStreak(kid, getRoomDateKey(nowMs, tz));
            kid.streakCurrent = streak.streakCurrent;
            kid.streakBest = streak.streakBest;
            kid.lastChoreDate = streak.lastChoreDate;
            newBadges = evaluateNewBadges(data, kidId, {
              wasOnTime,
              wasBounty: chore.assignmentType === 'bounty',
              streakOverride: streak.streakCurrent,
              nowMs
            });
            for (const b of newBadges) kid.badges[b] = nowMs;
          }
        },
        {
          type: 'chore_approved',
          targetRole: 'kid',
          kidId,
          title: `Auto-approved: +${awardedDb} DB!`,
          body: `${chore.title} earned right away.`,
          celebrate: true
        }
      );
      return { autoApproved: true, awardedDb, newBadges };
    }

    this.commit(
      (data) => {
        data.choreClaims[claimId] = {
          id: claimId,
          choreId,
          periodKey,
          kidId,
          status: 'pending_approval',
          kidNote: kidNote?.trim() || undefined,
          claimedAt: data.choreClaims[claimId]?.claimedAt ?? nowMs,
          submittedAt: nowMs,
          wasOnTime
        };
      },
      {
        type: 'chore_submitted',
        targetRole: 'parent',
        kidId,
        title: `${kidName} finished ${chore.title}`,
        body: kidNote?.trim() || 'Tap to review in Approval Queue.'
      }
    );
    return { autoApproved: false, newBadges: [] };
  }

  async resolveChoreClaim(
    claimId: string,
    action: 'approve' | 'reject',
    options?: { awardedDb?: number; feedback?: string }
  ): Promise<{ newBadges: string[] }> {
    const nowMs = Date.now();
    const tz = this.doc.data.settings.timeZone;
    const claim = this.doc.data.choreClaims[claimId];
    if (!claim) throw new Error('Claim not found.');
    const chore = this.doc.data.chores[claim.choreId];
    const title = chore?.title ?? 'Chore';
    let newBadges: string[] = [];

    if (action === 'reject') {
      this.commit(
        (data) => {
          data.choreClaims[claimId] = {
            ...claim,
            status: 'rejected',
            parentFeedback: options?.feedback?.trim() || 'Please double-check and try again.',
            resolvedAt: nowMs
          };
        },
        {
          type: 'chore_rejected',
          targetRole: 'kid',
          kidId: claim.kidId,
          title: `Redo requested: ${title}`,
          body: options?.feedback?.trim() || 'Check Dad’s feedback and resubmit.'
        }
      );
      return { newBadges: [] };
    }

    const fallbackAward = chore
      ? evaluateDeadline(chore, claim.submittedAt ?? nowMs, tz).effectiveValueDb
      : 1;
    const awardedDb = Math.max(0, Math.round(options?.awardedDb ?? fallbackAward));

    this.commit(
      (data) => {
        data.choreClaims[claimId] = {
          ...claim,
          status: 'approved',
          parentFeedback: options?.feedback?.trim() || undefined,
          resolvedAt: nowMs,
          awardedDb
        };
        if (awardedDb > 0) {
          const txId = generateId('tx');
          data.ledger[txId] = {
            id: txId,
            kidId: claim.kidId,
            type: 'chore_earned',
            amountDb: awardedDb,
            note: title,
            relatedId: claimId,
            createdAt: nowMs,
            createdBy: 'parent'
          };
        }
        const kid = data.kids[claim.kidId];
        if (kid) {
          const streak = computeUpdatedStreak(kid, getRoomDateKey(nowMs, tz));
          kid.streakCurrent = streak.streakCurrent;
          kid.streakBest = streak.streakBest;
          kid.lastChoreDate = streak.lastChoreDate;
          newBadges = evaluateNewBadges(data, claim.kidId, {
            wasOnTime: claim.wasOnTime,
            wasBounty: chore?.assignmentType === 'bounty',
            streakOverride: streak.streakCurrent,
            nowMs
          });
          for (const b of newBadges) kid.badges[b] = nowMs;
        }
      },
      {
        type: 'chore_approved',
        targetRole: 'kid',
        kidId: claim.kidId,
        title: `Approved! +${awardedDb} DB`,
        body: `${title} verified by Parent.`,
        celebrate: true
      }
    );

    return { newBadges };
  }

  async parentDirectCompleteChore(
    choreId: string,
    kidId: string,
    awardedDb?: number,
    note?: string
  ): Promise<{ newBadges: string[] }> {
    const nowMs = Date.now();
    const tz = this.doc.data.settings.timeZone;
    const chore = this.doc.data.chores[choreId];
    if (!chore) throw new Error('Chore not found.');
    const periodKey = getChorePeriodKey(chore, nowMs, tz);
    const claimId = getChoreClaimId(chore, periodKey, kidId);
    const deadline = evaluateDeadline(chore, nowMs, tz);
    const amount = Math.max(0, Math.round(awardedDb ?? (deadline.status === 'expired' ? chore.valueDb : deadline.effectiveValueDb)));
    const wasOnTime = deadline.hasDeadline && (deadline.status === 'upcoming' || deadline.status === 'due_soon');
    let newBadges: string[] = [];

    this.commit(
      (data) => {
        data.choreClaims[claimId] = {
          id: claimId,
          choreId,
          periodKey,
          kidId,
          status: 'approved',
          parentFeedback: note?.trim() || undefined,
          submittedAt: nowMs,
          resolvedAt: nowMs,
          awardedDb: amount,
          wasOnTime
        };
        if (amount > 0) {
          const txId = generateId('tx');
          data.ledger[txId] = {
            id: txId,
            kidId,
            type: 'chore_earned',
            amountDb: amount,
            note: note?.trim() ? `${chore.title} — ${note.trim()}` : chore.title,
            relatedId: claimId,
            createdAt: nowMs,
            createdBy: 'parent'
          };
        }
        const kid = data.kids[kidId];
        if (kid) {
          const streak = computeUpdatedStreak(kid, getRoomDateKey(nowMs, tz));
          kid.streakCurrent = streak.streakCurrent;
          kid.streakBest = streak.streakBest;
          kid.lastChoreDate = streak.lastChoreDate;
          newBadges = evaluateNewBadges(data, kidId, {
            wasOnTime,
            wasBounty: chore.assignmentType === 'bounty',
            streakOverride: streak.streakCurrent,
            nowMs
          });
          for (const b of newBadges) kid.badges[b] = nowMs;
        }
      },
      {
        type: 'chore_approved',
        targetRole: 'kid',
        kidId,
        title: `Chore credited: +${amount} DB!`,
        body: chore.title,
        celebrate: true
      }
    );
    return { newBadges };
  }

  async upsertReward(
    reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    const id = reward.id || generateId('rew');
    this.commit((data) => {
      data.rewards[id] = {
        ...reward,
        id,
        costDb: Math.max(1, Math.round(reward.costDb)),
        createdAt: reward.createdAt ?? data.rewards[id]?.createdAt ?? Date.now()
      };
    });
    return id;
  }

  async deleteReward(rewardId: string): Promise<void> {
    this.commit((data) => {
      delete data.rewards[rewardId];
    });
  }

  async requestRedemption(rewardId: string, kidId: string, kidNote?: string): Promise<void> {
    const nowMs = Date.now();
    const reward = this.doc.data.rewards[rewardId];
    if (!reward) throw new Error('Reward not found.');
    const elig = checkRewardEligibility(this.doc.data, kidId, reward, nowMs);
    if (!elig.eligible) throw new Error(elig.reason || 'Cannot redeem this reward right now.');
    const reqId = generateId('red');
    const kidName = this.doc.data.kids[kidId]?.name ?? 'Kid';
    this.commit(
      (data) => {
        data.redemptions[reqId] = {
          id: reqId,
          rewardId,
          rewardTitle: reward.title,
          rewardIcon: reward.icon,
          category: reward.category,
          kidId,
          costDb: reward.costDb,
          kidNote: kidNote?.trim() || undefined,
          status: 'pending',
          createdAt: nowMs
        };
      },
      {
        type: 'redemption_requested',
        targetRole: 'parent',
        kidId,
        title: `${kidName} wants ${reward.title}`,
        body: `${reward.costDb} DB reserved pending approval.`
      }
    );
  }

  async resolveRedemption(
    redemptionId: string,
    action: 'approve' | 'fulfill' | 'decline',
    parentNote?: string
  ): Promise<void> {
    const nowMs = Date.now();
    const red = this.doc.data.redemptions[redemptionId];
    if (!red) throw new Error('Redemption request not found.');

    if (action === 'decline') {
      this.commit(
        (data) => {
          data.redemptions[redemptionId] = {
            ...red,
            status: 'declined',
            parentNote: parentNote?.trim() || undefined,
            resolvedAt: nowMs
          };
        },
        {
          type: 'redemption_declined',
          targetRole: 'kid',
          kidId: red.kidId,
          title: `Refunded: ${red.rewardTitle}`,
          body: parentNote?.trim() || `${red.costDb} DB returned to your wallet.`
        }
      );
      return;
    }

    const wasAlreadyDebited = red.status === 'approved' || red.status === 'fulfilled';
    this.commit(
      (data) => {
        data.redemptions[redemptionId] = {
          ...red,
          status: action === 'fulfill' ? 'fulfilled' : 'approved',
          parentNote: parentNote?.trim() || red.parentNote,
          resolvedAt: red.resolvedAt ?? nowMs,
          fulfilledAt: action === 'fulfill' ? nowMs : red.fulfilledAt
        };
        if (!wasAlreadyDebited) {
          const txId = generateId('tx');
          data.ledger[txId] = {
            id: txId,
            kidId: red.kidId,
            type: 'redemption',
            amountDb: red.costDb,
            note: red.rewardTitle,
            relatedId: redemptionId,
            createdAt: nowMs,
            createdBy: 'parent'
          };
        }
      },
      {
        type: action === 'fulfill' ? 'redemption_fulfilled' : 'redemption_approved',
        targetRole: 'kid',
        kidId: red.kidId,
        title: action === 'fulfill' ? `Enjoy: ${red.rewardTitle}!` : `Approved: ${red.rewardTitle}`,
        body: parentNote?.trim() || `${red.costDb} DB spent from your wallet.`,
        celebrate: true
      }
    );
  }

  async addManualLedgerEntry(input: {
    kidId: string;
    type: Extract<LedgerEntryType, 'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'>;
    amountDb: number;
    note: string;
  }): Promise<void> {
    const amount = Math.max(1, Math.round(input.amountDb));
    const nowMs = Date.now();
    const isDebit = input.type === 'fine' || input.type === 'custom_spend' || input.type === 'iou_repay';
    if (isDebit && !this.doc.data.settings.allowNegativeBalance) {
      const bal = computeKidBalances(this.doc.data, input.kidId, nowMs, this.doc.data.settings.timeZone);
      if (bal.availableDb - amount < 0) {
        throw new Error('This would drop the balance below 0 DB (enable negative balances in Room Settings to allow).');
      }
    }
    const labelMap = {
      bonus: 'Bonus',
      gift: 'Gift',
      fine: 'Deduction',
      custom_spend: 'Spend',
      iou_repay: 'IOU Repayment'
    };
    this.commit(
      (data) => {
        const id = generateId('tx');
        data.ledger[id] = {
          id,
          kidId: input.kidId,
          type: input.type,
          amountDb: amount,
          note: input.note.trim() || labelMap[input.type],
          createdAt: nowMs,
          createdBy: 'parent'
        };
        const kid = data.kids[input.kidId];
        if (kid && !isDebit) {
          const newBadges = evaluateNewBadges(data, input.kidId, { nowMs });
          for (const b of newBadges) kid.badges[b] = nowMs;
        }
      },
      {
        type: isDebit ? 'fine' : 'bonus',
        targetRole: 'kid',
        kidId: input.kidId,
        title: `${isDebit ? '−' : '+'}${amount} DB ${labelMap[input.type]}`,
        body: input.note.trim() || labelMap[input.type],
        celebrate: !isDebit
      }
    );
  }

  async editLedgerEntry(
    entryId: string,
    patch: Partial<Pick<LedgerEntry, 'type' | 'amountDb' | 'note'>>
  ): Promise<void> {
    this.commit((data) => {
      const entry = data.ledger[entryId];
      if (!entry) return;
      if (patch.type !== undefined) entry.type = patch.type;
      if (patch.amountDb !== undefined) entry.amountDb = Math.max(1, Math.round(patch.amountDb));
      if (patch.note !== undefined) entry.note = patch.note.trim();
    });
  }

  async deleteLedgerEntry(entryId: string): Promise<void> {
    this.commit((data) => {
      delete data.ledger[entryId];
    });
  }

  async createKidRequest(input: {
    type: KidRequestType;
    fromKidId: string;
    toKidId?: string;
    amountDb: number;
    note: string;
  }): Promise<void> {
    const amount = Math.max(1, Math.round(input.amountDb));
    const nowMs = Date.now();
    if (input.type === 'transfer') {
      if (!input.toKidId || input.toKidId === input.fromKidId) {
        throw new Error('Choose a sibling to send Dadbucks to.');
      }
      const bal = computeKidBalances(this.doc.data, input.fromKidId, nowMs, this.doc.data.settings.timeZone);
      if (bal.availableDb < amount) {
        throw new Error(`Not enough available DB (you have ${bal.availableDb} DB).`);
      }
    }
    const id = generateId('req');
    const fromName = this.doc.data.kids[input.fromKidId]?.name ?? 'Kid';
    const toName = input.toKidId ? this.doc.data.kids[input.toKidId]?.name ?? 'Sibling' : '';
    this.commit(
      (data) => {
        data.requests[id] = {
          id,
          type: input.type,
          fromKidId: input.fromKidId,
          toKidId: input.toKidId,
          amountDb: amount,
          note: input.note.trim() || (input.type === 'transfer' ? `Gift to ${toName}` : 'IOU Request'),
          status: 'pending',
          createdAt: nowMs
        };
      },
      {
        type: 'request_created',
        targetRole: 'parent',
        kidId: input.fromKidId,
        title:
          input.type === 'transfer'
            ? `${fromName} wants to send ${amount} DB to ${toName}`
            : `${fromName} asked for a ${amount} DB IOU`,
        body: input.note.trim() || 'Waiting for Parent approval.'
      }
    );
  }

  async resolveKidRequest(
    requestId: string,
    action: 'approve' | 'decline',
    parentNote?: string
  ): Promise<void> {
    const nowMs = Date.now();
    const req = this.doc.data.requests[requestId];
    if (!req) throw new Error('Request not found.');
    if (action === 'decline') {
      this.commit(
        (data) => {
          data.requests[requestId] = {
            ...req,
            status: 'declined',
            parentNote: parentNote?.trim() || undefined,
            resolvedAt: nowMs
          };
        },
        {
          type: 'request_declined',
          targetRole: 'kid',
          kidId: req.fromKidId,
          title: req.type === 'transfer' ? 'Transfer declined' : 'IOU request declined',
          body: parentNote?.trim() || 'No Dadbucks were deducted.'
        }
      );
      return;
    }

    this.commit(
      (data) => {
        data.requests[requestId] = {
          ...req,
          status: 'approved',
          parentNote: parentNote?.trim() || undefined,
          resolvedAt: nowMs
        };
        if (req.type === 'transfer' && req.toKidId) {
          const outId = generateId('tx');
          const inId = generateId('tx');
          const toName = data.kids[req.toKidId]?.name ?? 'Sibling';
          const fromName = data.kids[req.fromKidId]?.name ?? 'Sibling';
          data.ledger[outId] = {
            id: outId,
            kidId: req.fromKidId,
            type: 'transfer_out',
            amountDb: req.amountDb,
            note: `Sent to ${toName}: ${req.note}`,
            relatedId: requestId,
            createdAt: nowMs,
            createdBy: 'parent'
          };
          data.ledger[inId] = {
            id: inId,
            kidId: req.toKidId,
            type: 'transfer_in',
            amountDb: req.amountDb,
            note: `From ${fromName}: ${req.note}`,
            relatedId: requestId,
            createdAt: nowMs,
            createdBy: 'parent'
          };
          const fromKid = data.kids[req.fromKidId];
          if (fromKid) {
            const badges = evaluateNewBadges(data, req.fromKidId, { sentTransfer: true, nowMs });
            for (const b of badges) fromKid.badges[b] = nowMs;
          }
        } else if (req.type === 'iou') {
          const advId = generateId('tx');
          data.ledger[advId] = {
            id: advId,
            kidId: req.fromKidId,
            type: 'iou_advance',
            amountDb: req.amountDb,
            note: `IOU Advance: ${req.note}`,
            relatedId: requestId,
            createdAt: nowMs,
            createdBy: 'parent'
          };
        }
      },
      {
        type: 'request_approved',
        targetRole: 'kid',
        kidId: req.fromKidId,
        title: req.type === 'transfer' ? `Transfer sent: ${req.amountDb} DB` : `IOU approved: +${req.amountDb} DB`,
        body: req.note,
        celebrate: req.type === 'iou'
      }
    );
  }

  async setKidGoal(
    kidId: string,
    input: { activeGoalId?: string | null; customGoal?: CustomGoal | null }
  ): Promise<void> {
    this.commit((data) => {
      const kid = data.kids[kidId];
      if (!kid) return;
      if (input.activeGoalId !== undefined) {
        kid.activeGoalId = input.activeGoalId || undefined;
        if (input.activeGoalId) kid.customGoal = undefined;
      }
      if (input.customGoal !== undefined) {
        kid.customGoal = input.customGoal || undefined;
        if (input.customGoal) kid.activeGoalId = undefined;
      }
    });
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
