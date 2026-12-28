import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck
} from 'firebase/app-check';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User
} from 'firebase/auth';
import {
  get,
  getDatabase,
  onValue,
  ref,
  remove,
  set,
  update,
  type Database,
  type Unsubscribe
} from 'firebase/database';
import {
  RECAPTCHA_SITE_KEY,
  firebaseConfig,
  isFirebaseConfigured
} from '../config/firebase';
import { FAMILY_QUEST_PRESETS, STARTER_CHORES, STARTER_REWARDS } from '../data/starterTemplates';
import { getRoomWeekKey } from '../engine/chores';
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
import { registerDevicePushToken } from './pushService';
import {
  defaultSettings,
  generateId,
  normalizeRoomData,
  sanitizeRoomId,
  stripUndefined
} from '../engine/normalize';
import type {
  AlertEvent,
  ApprovedKidDevice,
  ApprovedParent,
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
  ParentAccessState,
  ParentProfileRecord,
  PendingDevice,
  PendingParent,
  RewardItem,
  Role,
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
import {
  cacheRoomData,
  enqueueMutation,
  listQueuedMutations,
  loadCachedRoomData,
  removeQueuedMutation,
  updateQueuedMutation
} from './offlineStore';

function summarizeUpdates(updates: Record<string, unknown>): string {
  const keys = Object.keys(updates);
  if (keys.some((k) => k.startsWith('data/choreClaims/'))) return 'Chore update';
  if (keys.some((k) => k.startsWith('data/chores/'))) return 'Chore edit';
  if (keys.some((k) => k.startsWith('data/redemptions/'))) return 'Reward redemption';
  if (keys.some((k) => k.startsWith('data/rewards/'))) return 'Reward edit';
  if (keys.some((k) => k.startsWith('data/requests/'))) return 'Transfer / IOU request';
  if (keys.some((k) => k.startsWith('data/ledger/'))) return 'Balance adjustment';
  if (keys.some((k) => k.startsWith('data/settings'))) return 'Room settings';
  if (keys.some((k) => k.startsWith('data/kids/'))) return 'Kid profile update';
  if (keys.some((k) => k.startsWith('snapshots/'))) return 'Cloud snapshot';
  return 'Room update';
}

const MAX_SNAPSHOTS = 10;
const MAX_ALERTS = 50;

function isPermissionDeniedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  return /permission[_ -]?denied/i.test(msg) || /permission[_ -]?denied/i.test(code);
}

export class FirebaseRoomAdapter implements RoomDataAdapter {
  readonly mode = 'firebase' as const;
  private app: FirebaseApp | null = null;
  private appCheck: AppCheck | null = null;
  private auth: Auth | null = null;
  private db: Database | null = null;
  private uid: string | null = null;
  private ownerUid: string | null = null;
  private roomId = '';
  private role: Role = 'kid';
  private cachedData: RoomData | null = null;
  private cachedSnapshots: Record<string, CloudSnapshot> = {};
  private cachedAlerts: Record<string, AlertEvent> = {};
  private currentParentLabel = 'Parent';
  private appCheckStatus: DiagnosticsInfo['appCheck'] = RECAPTCHA_SITE_KEY ? 'init' : 'disabled';
  private authStatus: DiagnosticsInfo['auth'] = 'init';
  private lastError: string | null = null;
  private pendingQueueCount = 0;

  private ensureInit(): { auth: Auth; db: Database } {
    if (!isFirebaseConfigured()) {
      throw new Error(
        'Firebase is not configured yet. Update src/config/firebase.ts or use Try Interactive Demo.'
      );
    }
    if (!this.app) {
      this.app = initializeApp(firebaseConfig);
      if (RECAPTCHA_SITE_KEY) {
        try {
          this.appCheck = initializeAppCheck(this.app, {
            provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
            isTokenAutoRefreshEnabled: true
          });
          this.appCheckStatus = 'ok';
          void this.appCheck;
        } catch (err) {
          this.appCheckStatus = 'error';
          this.lastError = err instanceof Error ? err.message : String(err);
        }
      }
      this.auth = getAuth(this.app);
      this.db = getDatabase(this.app);
    }
    return { auth: this.auth!, db: this.db! };
  }

  private async ensureSignedIn(): Promise<{ uid: string; db: Database }> {
    const { auth, db } = this.ensureInit();
    await auth.authStateReady();
    if (auth.currentUser) {
      this.uid = auth.currentUser.uid;
      this.authStatus = 'ok';
      return { uid: auth.currentUser.uid, db };
    }
    this.authStatus = 'signed-out';
    throw new Error('Your session expired. Click Back to Sign In to reconnect.');
  }

  private async ensureParentSignedIn(): Promise<{ uid: string; email: string | null; db: Database }> {
    const { auth, db } = this.ensureInit();
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user || user.isAnonymous) {
      this.authStatus = 'signed-out';
      throw new Error('Please sign in with Google or email first to manage a family room.');
    }
    this.uid = user.uid;
    this.authStatus = 'ok';
    return { uid: user.uid, email: user.email, db };
  }

  getCurrentParentUser(): { uid: string; email: string | null } | null {
    if (!isFirebaseConfigured()) return null;
    const { auth } = this.ensureInit();
    const user = auth.currentUser;
    if (!user || user.isAnonymous) return null;
    return { uid: user.uid, email: user.email };
  }

  watchParentAuth(cb: (user: { uid: string; email: string | null } | null) => void): () => void {
    if (!isFirebaseConfigured()) {
      cb(null);
      return () => {};
    }
    const { auth } = this.ensureInit();
    return onAuthStateChanged(auth, (user: User | null) => {
      if (user && !user.isAnonymous) {
        this.uid = user.uid;
        this.authStatus = 'ok';
        cb({ uid: user.uid, email: user.email });
      } else {
        cb(null);
      }
    });
  }

  async signInParentWithGoogle(): Promise<{ uid: string; email: string | null }> {
    const { auth } = this.ensureInit();
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    this.uid = cred.user.uid;
    this.authStatus = 'ok';
    return { uid: cred.user.uid, email: cred.user.email };
  }

  async signInParentWithEmail(email: string, password: string): Promise<{ uid: string; email: string | null }> {
    const { auth } = this.ensureInit();
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    this.uid = cred.user.uid;
    this.authStatus = 'ok';
    return { uid: cred.user.uid, email: cred.user.email };
  }

  async createParentWithEmail(email: string, password: string): Promise<{ uid: string; email: string | null }> {
    const { auth } = this.ensureInit();
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    this.uid = cred.user.uid;
    this.authStatus = 'ok';
    return { uid: cred.user.uid, email: cred.user.email };
  }

  async signOutParent(): Promise<void> {
    if (!isFirebaseConfigured()) return;
    const { auth } = this.ensureInit();
    await signOut(auth);
    this.uid = null;
    this.authStatus = 'signed-out';
  }

  private roomPath(roomId = this.roomId): string {
    return `rooms/${roomId}`;
  }

  private async applyUpdate(updates: Record<string, unknown>): Promise<void> {
    const { db } = await this.ensureSignedIn();
    const cleaned = stripUndefined(updates);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await enqueueMutation({
        id: generateId('q'),
        roomId: this.roomId,
        updates: cleaned,
        summary: summarizeUpdates(cleaned),
        createdAt: Date.now()
      });
      this.pendingQueueCount = (await listQueuedMutations(this.roomId)).length;
      return;
    }
    try {
      await update(ref(db, this.roomPath()), cleaned);
      this.lastError = null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      if (/offline|network|timeout/i.test(msg)) {
        await enqueueMutation({
          id: generateId('q'),
          roomId: this.roomId,
          updates: cleaned,
          summary: summarizeUpdates(cleaned),
          createdAt: Date.now()
        });
        this.pendingQueueCount = (await listQueuedMutations(this.roomId)).length;
        return;
      }
      throw err;
    }
  }

  async syncNow(): Promise<{ synced: number; failed: Array<{ id: string; error: string }> }> {
    if (!this.roomId) return { synced: 0, failed: [] };
    const { db } = await this.ensureSignedIn();
    const queued = await listQueuedMutations(this.roomId);
    let synced = 0;
    const failed: Array<{ id: string; error: string }> = [];

    for (const item of queued) {
      try {
        await update(ref(db, this.roomPath()), item.updates);
        await removeQueuedMutation(item.id);
        synced += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await updateQueuedMutation(item.id, { lastError: msg });
        failed.push({ id: item.id, error: msg });
      }
    }

    this.pendingQueueCount = (await listQueuedMutations(this.roomId)).length;
    try {
      const snap = await get(ref(db, `${this.roomPath()}/data`));
      if (snap.exists()) {
        this.cachedData = normalizeRoomData(snap.val() as Partial<RoomData>);
        await cacheRoomData(this.roomId, this.cachedData);
      }
    } catch {
      // keep existing cache if refresh fails
    }
    return { synced, failed };
  }

  async listQueuedMutations(): Promise<
    Array<{ id: string; createdAt: number; summary: string; lastError?: string }>
  > {
    if (!this.roomId) return [];
    const items = await listQueuedMutations(this.roomId);
    this.pendingQueueCount = items.length;
    return items
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((item) => ({
        id: item.id,
        createdAt: item.createdAt,
        summary: item.summary || summarizeUpdates(item.updates),
        lastError: item.lastError
      }));
  }

  async discardQueuedMutation(id: string): Promise<void> {
    await removeQueuedMutation(id);
    this.pendingQueueCount = (await listQueuedMutations(this.roomId)).length;
  }

  private alertUpdate(alert: Omit<AlertEvent, 'id' | 'createdAt'>): Record<string, unknown> {
    const id = generateId('alert');
    const newAlert = stripUndefined({
      ...alert,
      id,
      createdAt: Date.now(),
      fromUid: this.uid ?? undefined
    }) as AlertEvent;
    const updates: Record<string, unknown> = {
      [`alerts/${id}`]: newAlert
    };
    // Only parent accounts are permitted to prune existing alert nodes in RTDB rules.
    if (this.role === 'parent') {
      const nextAlerts: Record<string, AlertEvent> = {
        ...this.cachedAlerts,
        [id]: newAlert
      };
      const sorted = Object.values(nextAlerts).sort((a, b) => b.createdAt - a.createdAt);
      for (const stale of sorted.slice(MAX_ALERTS)) {
        updates[`alerts/${stale.id}`] = null;
        delete nextAlerts[stale.id];
      }
      this.cachedAlerts = nextAlerts;
    }
    return updates;
  }

  async createRoom(input: CreateRoomInput): Promise<SessionState> {
    const cleanId = sanitizeRoomId(input.roomId);
    if (cleanId.length < 3) throw new Error('Room ID must be at least 3 letters or numbers.');
    if (input.kids.length === 0) throw new Error('Add at least one child profile.');

    const { uid, email, db } = await this.ensureParentSignedIn();
    try {
      const existing = await get(ref(db, `${this.roomPath(cleanId)}/updatedAt`));
      if (existing.exists()) {
        throw new Error(`Room "${cleanId}" already exists. Choose a different Room ID or open it.`);
      }
    } catch (err) {
      if (!isPermissionDeniedError(err)) throw err;
    }

    const kids: RoomData['kids'] = {};
    const kidOrder: string[] = [];

    for (const k of input.kids) {
      const kidId = generateId('kid');
      kidOrder.push(kidId);
      kids[kidId] = {
        id: kidId,
        name: k.name.trim(),
        avatar: k.avatar,
        color: k.color,
        uiMode: k.uiMode === 'junior' ? 'junior' : 'standard',
        streakCurrent: 0,
        streakBest: 0,
        badges: {}
      };
    }

    const nowMs = Date.now();
    const chores: RoomData['chores'] = {};
    const rewards: RoomData['rewards'] = {};
    if (input.includeStarterPack) {
      STARTER_CHORES.forEach((tpl, idx) => {
        const id = `chore_${idx + 1}`;
        const { starterKidSlot, ...choreFields } = tpl;
        const targetKidId =
          choreFields.assignmentType === 'specific'
            ? kidOrder[starterKidSlot ?? 0] ?? kidOrder[0]
            : undefined;
        chores[id] = {
          ...choreFields,
          id,
          assignedKidIds: targetKidId ? [targetKidId] : [],
          archived: false,
          createdAt: nowMs - (STARTER_CHORES.length - idx) * 1000
        };
      });
      STARTER_REWARDS.forEach((tpl, idx) => {
        const id = `rew_${idx + 1}`;
        rewards[id] = {
          ...tpl,
          id,
          active: true,
          createdAt: nowMs - (STARTER_REWARDS.length - idx) * 1000
        };
      });
    }

    const ownerLabel = (email ? email.split('@')[0] : 'Room Owner').slice(0, 60) || 'Room Owner';
    const doc: RoomDocument = {
      updatedAt: nowMs,
      ownerUid: uid,
      parentUids: { [uid]: true },
      parentProfiles: {
        [uid]: {
          email: (email ?? '').trim().slice(0, 120),
          label: ownerLabel,
          approvedAt: nowMs
        }
      },
      data: normalizeRoomData({
        settings: defaultSettings({
          familyName: input.familyName.trim() || 'My Family',
          roomIcon: input.roomIcon,
          accentColor: input.accentColor,
          timeZone: input.timeZone
        }),
        kidOrder,
        kids,
        chores,
        rewards,
        familyQuest: input.includeStarterQuest
          ? {
              id: 'quest_starter',
              weekKey: getRoomWeekKey(nowMs, input.timeZone),
              ...FAMILY_QUEST_PRESETS[0],
              createdAt: nowMs
            }
          : undefined
      })
    };

    const payload = stripUndefined(doc);

    try {
      await set(ref(db, this.roomPath(cleanId)), payload);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        throw new Error(
          `Permission denied creating room "${cleanId}". That Room ID may already belong to another family, or the latest database.rules.json has not been published to Firebase Realtime Database yet.`
        );
      }
      throw err;
    }
    this.roomId = cleanId;
    this.role = 'parent';
    this.ownerUid = uid;
    this.currentParentLabel = ownerLabel;
    this.cachedData = doc.data;
    await cacheRoomData(cleanId, doc.data);
    return { mode: 'firebase', roomId: cleanId, role: 'parent', ownerEmail: email };
  }

  async openRoomAsParent(roomId: string): Promise<SessionState> {
    const cleanId = sanitizeRoomId(roomId);
    if (cleanId.length < 3) throw new Error('Enter a valid Room ID.');
    const { email, db } = await this.ensureParentSignedIn();

    let snap;
    try {
      snap = await get(ref(db, `${this.roomPath(cleanId)}/data`));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        throw new Error(
          `Room "${cleanId}" was not found or your account does not have parent access to it.`
        );
      }
      throw err;
    }
    if (!snap.exists()) {
      throw new Error(`Room "${cleanId}" was not found or your account does not own it.`);
    }
    this.roomId = cleanId;
    this.role = 'parent';
    this.currentParentLabel = (email ? email.split('@')[0] : 'Parent').slice(0, 60) || 'Parent';
    const normalized = normalizeRoomData(snap.val() as Partial<RoomData>);
    this.cachedData = normalized;
    await cacheRoomData(cleanId, normalized);
    return { mode: 'firebase', roomId: cleanId, role: 'parent', ownerEmail: email };
  }

  async requestKidDeviceAccess(
    roomId: string,
    label: string,
    onApproved: (session: SessionState) => void,
    onError: (message: string) => void
  ): Promise<() => void> {
    const cleanId = sanitizeRoomId(roomId);
    if (cleanId.length < 3) throw new Error('Enter a valid Room ID.');
    const cleanLabel = label.trim().slice(0, 60) || 'Kid device';

    const { auth, db } = this.ensureInit();
    await auth.authStateReady();
    // Ensure anonymous session for kid device pairing (never overwrites a signed-in parent accidentally)
    let uid: string;
    if (auth.currentUser && auth.currentUser.isAnonymous) {
      uid = auth.currentUser.uid;
    } else if (auth.currentUser && !auth.currentUser.isAnonymous) {
      throw new Error('You are signed in as a parent on this browser. Sign out first to pair it as a kid device.');
    } else {
      const cred = await signInAnonymously(auth);
      uid = cred.user.uid;
    }
    this.uid = uid;
    this.authStatus = 'ok';

    // Check if already approved
    const existing = await get(ref(db, `${this.roomPath(cleanId)}/kidUids/${uid}`));
    if (existing.exists()) {
      const val = existing.val() as { kidId: string };
      this.roomId = cleanId;
      this.role = 'kid';
      onApproved({ mode: 'firebase', roomId: cleanId, role: 'kid', kidId: val.kidId });
      return () => {};
    }

    // Submit pending pairing request (only writable for own UID when not already created)
    const pendingSnap = await get(ref(db, `${this.roomPath(cleanId)}/pendingDevices/${uid}`));
    if (!pendingSnap.exists()) {
      await set(ref(db, `${this.roomPath(cleanId)}/pendingDevices/${uid}`), {
        label: cleanLabel,
        createdAt: Date.now()
      });
    }

    const unsub = onValue(
      ref(db, `${this.roomPath(cleanId)}/kidUids/${uid}`),
      (snap) => {
        if (snap.exists()) {
          const val = snap.val() as { kidId?: string };
          if (val?.kidId) {
            this.roomId = cleanId;
            this.role = 'kid';
            unsub();
            onApproved({ mode: 'firebase', roomId: cleanId, role: 'kid', kidId: val.kidId });
          }
        }
      },
      (err) => onError(err.message)
    );
    return unsub;
  }

  async requestCoParentAccess(
    roomId: string,
    label: string,
    onApproved: (session: SessionState) => void,
    onError: (message: string) => void
  ): Promise<() => void> {
    const cleanId = sanitizeRoomId(roomId);
    if (cleanId.length < 3) throw new Error('Enter a valid Room ID.');

    const { uid, email, db } = await this.ensureParentSignedIn();
    const fallbackLabel = email ? email.split('@')[0] : 'Co-Parent';
    const cleanLabel = label.trim().slice(0, 60) || fallbackLabel.slice(0, 60) || 'Co-Parent';

    // Check if this parent account already has access
    let existingParent;
    try {
      existingParent = await get(ref(db, `${this.roomPath(cleanId)}/parentUids/${uid}`));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        throw new Error(
          `Permission denied checking access for room "${cleanId}". Make sure the latest database.rules.json is published.`
        );
      }
      throw err;
    }
    if (existingParent.exists() && existingParent.val() === true) {
      const session = await this.openRoomAsParent(cleanId);
      onApproved(session);
      return () => {};
    }

    // Submit pending co-parent request if not already pending
    let pendingSnap;
    try {
      pendingSnap = await get(ref(db, `${this.roomPath(cleanId)}/pendingParents/${uid}`));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        throw new Error(
          `Permission denied requesting co-parent access to room "${cleanId}". Make sure the latest database.rules.json is published.`
        );
      }
      throw err;
    }

    if (!pendingSnap.exists()) {
      try {
        await set(ref(db, `${this.roomPath(cleanId)}/pendingParents/${uid}`), {
          email: (email ?? '').trim().slice(0, 120),
          label: cleanLabel,
          createdAt: Date.now()
        });
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          throw new Error(
            `Room "${cleanId}" was not found or cannot accept co-parent requests. Double-check the Room ID with the room owner.`
          );
        }
        throw err;
      }
    }

    let resolved = false;
    const unsub = onValue(
      ref(db, `${this.roomPath(cleanId)}/parentUids/${uid}`),
      (snap) => {
        if (resolved) return;
        if (snap.exists() && snap.val() === true) {
          resolved = true;
          unsub();
          void this.openRoomAsParent(cleanId)
            .then((session) => onApproved(session))
            .catch((err) => onError(err instanceof Error ? err.message : String(err)));
        }
      },
      (err) => {
        if (resolved) return;
        if (isPermissionDeniedError(err)) {
          onError(`Permission denied watching co-parent approval for room "${cleanId}".`);
        } else {
          onError(err.message);
        }
      }
    );

    return () => {
      resolved = true;
      unsub();
    };
  }

  async cancelCoParentRequest(roomId: string): Promise<void> {
    const cleanId = sanitizeRoomId(roomId);
    if (cleanId.length < 3) return;
    const { uid, db } = await this.ensureParentSignedIn();
    try {
      await remove(ref(db, `${this.roomPath(cleanId)}/pendingParents/${uid}`));
    } catch {
      // Ignore if already removed or offline
    }
  }

  async lockRoom(): Promise<void> {
    if (!this.roomId || !this.uid || !this.db) {
      this.roomId = '';
      this.ownerUid = null;
      this.cachedData = null;
      return;
    }
    try {
      if (this.role === 'kid') {
        await remove(ref(this.db, `${this.roomPath()}/kidUids/${this.uid}`));
      }
    } catch {
      // ignore if offline
    }
    this.roomId = '';
    this.ownerUid = null;
    this.cachedData = null;
    this.cachedAlerts = {};
  }

  subscribeParents(onUpdate: (state: ParentAccessState) => void): () => void {
    let ownerUid: string | null = null;
    let currentUid: string | null = null;
    let parentUids: Record<string, boolean> = {};
    let profiles: Record<string, ParentProfileRecord> = {};
    let pending: PendingParent[] = [];
    let pendingUnsub: Unsubscribe | null = null;
    const unsubs: Unsubscribe[] = [];
    let cancelled = false;

    const emit = () => {
      const uids = new Set<string>(Object.keys(parentUids).filter((id) => parentUids[id] === true));
      if (ownerUid) uids.add(ownerUid);
      const approved: ApprovedParent[] = Array.from(uids)
        .map((uid) => {
          const prof = profiles[uid];
          const isOwner = ownerUid === uid;
          return {
            uid,
            email: prof?.email || undefined,
            label: prof?.label || (isOwner ? 'Room Owner' : 'Co-Parent'),
            isOwner,
            approvedAt: prof?.approvedAt
          };
        })
        .sort((a, b) => {
          if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
          return (a.approvedAt ?? 0) - (b.approvedAt ?? 0);
        });

      onUpdate({
        ownerUid,
        currentUid,
        isOwner: Boolean(ownerUid && currentUid && ownerUid === currentUid),
        pending: ownerUid === currentUid ? pending : [],
        approved
      });
    };

    void (async () => {
      try {
        const { uid, db } = await this.ensureParentSignedIn();
        if (cancelled) return;
        currentUid = uid;

        unsubs.push(
          onValue(ref(db, `${this.roomPath()}/ownerUid`), (snap) => {
            ownerUid = snap.exists() ? String(snap.val()) : null;
            this.ownerUid = ownerUid;
            if (ownerUid && ownerUid === currentUid && !pendingUnsub) {
              pendingUnsub = onValue(ref(db, `${this.roomPath()}/pendingParents`), (pSnap) => {
                const raw =
                  (pSnap.val() as Record<string, { email?: string; label: string; createdAt: number }>) ??
                  {};
                pending = Object.entries(raw)
                  .map(([pUid, v]) => ({
                    uid: pUid,
                    email: v.email ?? '',
                    label: v.label,
                    createdAt: v.createdAt
                  }))
                  .sort((a, b) => b.createdAt - a.createdAt);
                emit();
              });
            } else if ((!ownerUid || ownerUid !== currentUid) && pendingUnsub) {
              pendingUnsub();
              pendingUnsub = null;
              pending = [];
            }
            emit();
          })
        );

        unsubs.push(
          onValue(ref(db, `${this.roomPath()}/parentUids`), (snap) => {
            parentUids = (snap.val() as Record<string, boolean>) ?? {};
            emit();
          })
        );

        unsubs.push(
          onValue(ref(db, `${this.roomPath()}/parentProfiles`), (snap) => {
            profiles = (snap.val() as Record<string, ParentProfileRecord>) ?? {};
            if (currentUid && profiles[currentUid]?.label) {
              this.currentParentLabel = profiles[currentUid].label;
            }
            emit();
          })
        );
      } catch {
        // Not signed in as parent
      }
    })();

    return () => {
      cancelled = true;
      if (pendingUnsub) pendingUnsub();
      for (const u of unsubs) u();
    };
  }

  async approvePendingParent(uid: string, label: string, email?: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    const cleanLabel = label.trim().slice(0, 60) || 'Co-Parent';
    try {
      await update(ref(db, this.roomPath()), {
        [`parentUids/${uid}`]: true,
        [`parentProfiles/${uid}`]: {
          email: (email ?? '').trim().slice(0, 120),
          label: cleanLabel,
          approvedAt: Date.now()
        },
        [`pendingParents/${uid}`]: null
      });
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        throw new Error('Only the room owner can approve co-parent access.');
      }
      throw err;
    }
  }

  async rejectPendingParent(uid: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    try {
      await remove(ref(db, `${this.roomPath()}/pendingParents/${uid}`));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        throw new Error('Only the room owner can dismiss co-parent requests.');
      }
      throw err;
    }
  }

  async revokeCoParent(uid: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    if (this.ownerUid && uid === this.ownerUid) {
      throw new Error('The room owner cannot be revoked.');
    }
    try {
      await update(ref(db, this.roomPath()), {
        [`parentUids/${uid}`]: null,
        [`parentProfiles/${uid}`]: null
      });
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        throw new Error('Only the room owner can revoke co-parent access.');
      }
      throw err;
    }
  }

  subscribeDevices(
    onUpdate: (pending: PendingDevice[], approved: ApprovedKidDevice[]) => void
  ): () => void {
    let pending: PendingDevice[] = [];
    let approved: ApprovedKidDevice[] = [];
    const unsubs: Unsubscribe[] = [];
    let cancelled = false;

    void (async () => {
      try {
        const { db } = await this.ensureParentSignedIn();
        if (cancelled) return;
        unsubs.push(
          onValue(ref(db, `${this.roomPath()}/pendingDevices`), (snap) => {
            const raw = (snap.val() as Record<string, { label: string; createdAt: number }>) ?? {};
            pending = Object.entries(raw)
              .map(([uid, v]) => ({ uid, label: v.label, createdAt: v.createdAt }))
              .sort((a, b) => b.createdAt - a.createdAt);
            onUpdate(pending, approved);
          })
        );
        unsubs.push(
          onValue(ref(db, `${this.roomPath()}/kidUids`), (snap) => {
            const raw =
              (snap.val() as Record<string, { kidId: string; label?: string; approvedAt?: number }>) ?? {};
            approved = Object.entries(raw).map(([uid, v]) => ({
              uid,
              kidId: v.kidId,
              label: v.label,
              approvedAt: v.approvedAt
            }));
            onUpdate(pending, approved);
          })
        );
      } catch {
        // Not signed in as parent
      }
    })();

    return () => {
      cancelled = true;
      for (const u of unsubs) u();
    };
  }

  async approvePendingDevice(uid: string, kidId: string, label: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    await update(ref(db, this.roomPath()), {
      [`kidUids/${uid}`]: { kidId, label: label.slice(0, 60), approvedAt: Date.now() },
      [`pendingDevices/${uid}`]: null
    });
  }

  async rejectPendingDevice(uid: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    await remove(ref(db, `${this.roomPath()}/pendingDevices/${uid}`));
  }

  async revokeKidDevice(uid: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    await remove(ref(db, `${this.roomPath()}/kidUids/${uid}`));
  }

  subscribeRoom(
    roomId: string,
    onData: (data: RoomData, alerts: AlertEvent[], snapshots: CloudSnapshot[]) => void,
    onStatus: (status: SyncStatus, message?: string) => void
  ): () => void {
    this.roomId = sanitizeRoomId(roomId);
    const unsubs: Unsubscribe[] = [];
    let cancelled = false;

    void (async () => {
      const cached = await loadCachedRoomData(this.roomId);
      if (cached && !cancelled) {
        this.cachedData = normalizeRoomData(cached);
        onData(this.cachedData, [], []);
      }

      try {
        const { db } = await this.ensureSignedIn();
        if (cancelled) return;
        onStatus(navigator.onLine ? 'syncing' : 'offline');

        let latestAlerts: AlertEvent[] = [];
        let latestSnapshots: CloudSnapshot[] = [];

        unsubs.push(
          onValue(
            ref(db, `${this.roomPath()}/data`),
            (snap) => {
              if (!snap.exists()) return;
              const normalized = normalizeRoomData(snap.val() as Partial<RoomData>);
              this.cachedData = normalized;
              void cacheRoomData(this.roomId, normalized);
              onData(normalized, latestAlerts, latestSnapshots);
              onStatus(navigator.onLine ? 'live' : 'offline', 'Synced');
            },
            (err) => {
              this.lastError = err.message;
              onStatus('error', err.message);
            }
          )
        );

        unsubs.push(
          onValue(ref(db, `${this.roomPath()}/alerts`), (snap) => {
            const raw = (snap.val() as Record<string, AlertEvent>) ?? {};
            this.cachedAlerts = raw;
            latestAlerts = Object.values(raw).sort((a, b) => b.createdAt - a.createdAt);
            if (this.cachedData) onData(this.cachedData, latestAlerts, latestSnapshots);
          })
        );

        unsubs.push(
          onValue(ref(db, `${this.roomPath()}/snapshots`), (snap) => {
            const raw = (snap.val() as Record<string, CloudSnapshot>) ?? {};
            this.cachedSnapshots = raw;
            latestSnapshots = Object.values(raw).sort((a, b) => b.createdAt - a.createdAt);
            if (this.cachedData) onData(this.cachedData, latestAlerts, latestSnapshots);
          })
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.lastError = msg;
        if (!cancelled) onStatus('error', msg);
      }
    })();

    return () => {
      cancelled = true;
      for (const u of unsubs) u();
    };
  }

  private getData(): RoomData {
    if (!this.cachedData) throw new Error('Room data is not loaded yet.');
    return this.cachedData;
  }

  private async commitPlan<T>(plan: MutationPlan<T>): Promise<T> {
    const updates: Record<string, unknown> = { ...plan.rtdbUpdates };
    if (plan.alert) {
      Object.assign(updates, this.alertUpdate(plan.alert));
    }
    await this.applyUpdate(updates);
    this.cachedData = plan.nextData;
    return plan.result;
  }

  private currentActor(): { uid?: string; label: string } {
    return {
      uid: this.uid ?? undefined,
      label: this.currentParentLabel || 'Parent'
    };
  }

  async updateSettings(patch: Partial<RoomSettings>): Promise<void> {
    await this.commitPlan(buildUpdateSettingsMutation(this.getData(), patch));
  }

  async setStreakPause(active: boolean, reason?: string): Promise<void> {
    await this.commitPlan(buildSetStreakPauseMutation(this.getData(), active, reason));
  }

  async updateParentHandoffNote(note: string): Promise<void> {
    await this.commitPlan(
      buildUpdateParentHandoffNoteMutation(this.getData(), note, this.currentActor())
    );
  }

  async addKid(input: { name: string; avatar: string; color: string }): Promise<string> {
    return this.commitPlan(buildAddKidMutation(this.getData(), input));
  }

  async updateKidProfile(
    kidId: string,
    patch: { name?: string; avatar?: string; color?: string; uiMode?: KidUiMode }
  ): Promise<void> {
    await this.commitPlan(buildUpdateKidProfileMutation(this.getData(), kidId, patch));
  }

  async removeKid(kidId: string): Promise<void> {
    await this.commitPlan(buildRemoveKidMutation(this.getData(), kidId));
  }

  async upsertChore(
    chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    return this.commitPlan(buildUpsertChoreMutation(this.getData(), chore));
  }

  async archiveChore(choreId: string, archived: boolean): Promise<void> {
    await this.commitPlan(buildArchiveChoreMutation(this.getData(), choreId, archived));
  }

  async deleteChore(choreId: string): Promise<void> {
    await this.commitPlan(buildDeleteChoreMutation(this.getData(), choreId));
  }

  async claimBounty(choreId: string, kidId: string): Promise<void> {
    await this.commitPlan(buildClaimBountyMutation(this.getData(), choreId, kidId));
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
        this.getData(),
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
    choreId: string,
    kidId: string,
    blob: Blob,
    _dataUrl: string
  ): Promise<PhotoProofPayload> {
    if (!this.roomId) throw new Error('Room is not connected.');
    const app = this.app;
    if (!app) throw new Error('Firebase app is not initialized.');
    const storageMod = await import('firebase/storage');
    const storage = storageMod.getStorage(app);
    const nowMs = Date.now();
    const expiresAt = nowMs + PHOTO_PROOF_RETENTION_MS;
    const safeChore = choreId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'chore';
    const safeKid = kidId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'kid';
    const path = `rooms/${this.roomId}/proofs/${safeKid}_${safeChore}_${nowMs}.jpg`;
    const storageRef = storageMod.ref(storage, path);
    const snap = await storageMod.uploadBytes(storageRef, blob, {
      contentType: 'image/jpeg',
      customMetadata: {
        roomId: this.roomId,
        kidId: safeKid,
        expiresAt: String(expiresAt)
      }
    });
    const photoUrl = await storageMod.getDownloadURL(snap.ref);
    return {
      photoUrl,
      photoStoragePath: path,
      photoExpiresAt: expiresAt
    };
  }

  async enableBackgroundPush(
    vapidKey: string,
    role: 'parent' | 'kid',
    kidId?: string
  ): Promise<string> {
    if (!this.roomId || !this.app || !this.db || !this.uid) {
      throw new Error('Sign in and open a Firebase room first.');
    }
    const token = await registerDevicePushToken(this.app, vapidKey);
    const record: Record<string, unknown> = {
      token,
      role,
      updatedAt: Date.now()
    };
    if (kidId) record.kidId = kidId;
    if (role === 'parent' && this.currentParentLabel) {
      record.label = this.currentParentLabel.slice(0, 60);
    }
    await set(ref(this.db, `${this.roomPath()}/fcmTokens/${this.uid}`), record);
    return token;
  }

  async disableBackgroundPush(): Promise<void> {
    if (!this.roomId || !this.db || !this.uid) return;
    await remove(ref(this.db, `${this.roomPath()}/fcmTokens/${this.uid}`));
  }

  async resolveChoreClaim(
    claimId: string,
    action: 'approve' | 'reject',
    options?: { awardedDb?: number; feedback?: string }
  ): Promise<{ newBadges: string[] }> {
    return this.commitPlan(
      buildResolveChoreClaimMutation(
        this.getData(),
        claimId,
        action,
        options,
        Date.now(),
        this.currentActor()
      )
    );
  }

  async batchApproveClaims(
    claimIds: string[]
  ): Promise<{ approvedCount: number; totalDb: number; newBadgesCount: number }> {
    return this.commitPlan(
      buildBatchApproveClaimsMutation(this.getData(), claimIds, this.currentActor())
    );
  }

  async undoPendingChoreClaim(claimId: string, kidId: string): Promise<void> {
    await this.commitPlan(buildUndoPendingChoreClaimMutation(this.getData(), claimId, kidId));
  }

  async parentDirectCompleteChore(
    choreId: string,
    kidId: string,
    awardedDb?: number,
    note?: string
  ): Promise<{ newBadges: string[] }> {
    return this.commitPlan(
      buildParentDirectCompleteChoreMutation(
        this.getData(),
        choreId,
        kidId,
        awardedDb,
        note,
        Date.now(),
        this.currentActor()
      )
    );
  }

  async upsertReward(
    reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    return this.commitPlan(buildUpsertRewardMutation(this.getData(), reward));
  }

  async deleteReward(rewardId: string): Promise<void> {
    await this.commitPlan(buildDeleteRewardMutation(this.getData(), rewardId));
  }

  async requestRedemption(rewardId: string, kidId: string, kidNote?: string): Promise<void> {
    await this.commitPlan(buildRequestRedemptionMutation(this.getData(), rewardId, kidId, kidNote));
  }

  async cancelPendingRedemption(redemptionId: string, kidId: string): Promise<void> {
    await this.commitPlan(buildCancelPendingRedemptionMutation(this.getData(), redemptionId, kidId));
  }

  async resolveRedemption(
    redemptionId: string,
    action: 'approve' | 'fulfill' | 'decline',
    parentNote?: string
  ): Promise<void> {
    await this.commitPlan(
      buildResolveRedemptionMutation(
        this.getData(),
        redemptionId,
        action,
        parentNote,
        Date.now(),
        this.currentActor()
      )
    );
  }

  async addManualLedgerEntry(input: {
    kidId: string;
    type: Extract<LedgerEntryType, 'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'>;
    amountDb: number;
    note: string;
  }): Promise<void> {
    await this.commitPlan(
      buildAddManualLedgerEntryMutation(this.getData(), input, Date.now(), this.currentActor())
    );
  }

  async editLedgerEntry(
    entryId: string,
    patch: Partial<Pick<LedgerEntry, 'type' | 'amountDb' | 'note'>>
  ): Promise<void> {
    await this.commitPlan(buildEditLedgerEntryMutation(this.getData(), entryId, patch));
  }

  async deleteLedgerEntry(entryId: string): Promise<void> {
    await this.commitPlan(buildDeleteLedgerEntryMutation(this.getData(), entryId));
  }

  async createKidRequest(input: {
    type: KidRequestType;
    fromKidId: string;
    toKidId?: string;
    amountDb: number;
    note: string;
  }): Promise<void> {
    await this.commitPlan(buildCreateKidRequestMutation(this.getData(), input));
  }

  async cancelPendingKidRequest(requestId: string, kidId: string): Promise<void> {
    await this.commitPlan(buildCancelPendingKidRequestMutation(this.getData(), requestId, kidId));
  }

  async resolveKidRequest(
    requestId: string,
    action: 'approve' | 'decline',
    parentNote?: string
  ): Promise<void> {
    await this.commitPlan(
      buildResolveKidRequestMutation(
        this.getData(),
        requestId,
        action,
        parentNote,
        Date.now(),
        this.currentActor()
      )
    );
  }

  async setKidGoal(
    kidId: string,
    input: { activeGoalId?: string | null; customGoal?: CustomGoal | null }
  ): Promise<void> {
    await this.commitPlan(buildSetKidGoalMutation(this.getData(), kidId, input));
  }

  async approveKidGoal(
    kidId: string,
    options: { targetDb?: number; parentMatchPct?: number }
  ): Promise<void> {
    await this.commitPlan(
      buildApproveKidGoalMutation(this.getData(), kidId, options, Date.now(), this.currentActor())
    );
  }

  async fulfillNamedGoal(
    kidId: string
  ): Promise<{ matchDb: number; kidShareDb: number; newBadges: string[] }> {
    return this.commitPlan(
      buildFulfillNamedGoalMutation(this.getData(), kidId, Date.now(), this.currentActor())
    );
  }

  async setFamilyQuest(quest: FamilyQuestInput | null): Promise<void> {
    await this.commitPlan(buildSetFamilyQuestMutation(this.getData(), quest));
  }

  async claimFamilyQuest(): Promise<{ bonusDbPerKid: number; rewardedKids: number }> {
    return this.commitPlan(
      buildClaimFamilyQuestMutation(this.getData(), Date.now(), this.currentActor())
    );
  }

  async setMysteryBounty(bounty: MysteryBountyInput | null): Promise<void> {
    await this.commitPlan(buildSetMysteryBountyMutation(this.getData(), bounty));
  }

  async revealMysteryBounty(kidId: string): Promise<MysteryBounty> {
    return this.commitPlan(buildRevealMysteryBountyMutation(this.getData(), kidId));
  }

  async setKidCosmetics(
    kidId: string,
    patch: { banknoteTheme?: BanknoteThemeId; avatarFrame?: AvatarFrameId }
  ): Promise<void> {
    await this.commitPlan(buildSetKidCosmeticsMutation(this.getData(), kidId, patch));
  }

  async saveCloudSnapshot(
    label: string,
    trigger: CloudSnapshot['trigger'] = 'manual'
  ): Promise<CloudSnapshot> {
    const d = this.getData();
    const id = generateId('snap');
    const snap: CloudSnapshot = {
      id,
      createdAt: Date.now(),
      label: label.trim() || 'Snapshot',
      trigger,
      summary: `${d.kidOrder.length} kids · ${Object.keys(d.chores).length} chores · ${Object.keys(d.rewards).length} rewards`,
      data: structuredClone(d)
    };
    const nextSnaps = { ...this.cachedSnapshots, [id]: snap };
    const sorted = Object.values(nextSnaps).sort((a, b) => b.createdAt - a.createdAt);
    const updates: Record<string, unknown> = { [`snapshots/${id}`]: snap };
    for (const stale of sorted.slice(MAX_SNAPSHOTS)) {
      updates[`snapshots/${stale.id}`] = null;
    }
    await this.applyUpdate(updates);
    return snap;
  }

  async restoreCloudSnapshot(snapshotId: string): Promise<void> {
    const target = this.cachedSnapshots[snapshotId];
    if (!target) throw new Error('Snapshot not found.');
    await this.saveCloudSnapshot('Before Restore Safety Backup', 'pre_restore');
    await this.applyUpdate({
      updatedAt: Date.now(),
      'data': normalizeRoomData(target.data)
    });
  }

  async exportRoomJson(): Promise<string> {
    return JSON.stringify(
      {
        app: 'dadbucks',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: this.getData()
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
    await this.applyUpdate({ updatedAt: Date.now(), data: normalizeRoomData(rawData) });
  }

  getDiagnostics(): DiagnosticsInfo {
    return {
      mode: 'firebase',
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      appCheck: this.appCheckStatus,
      auth: this.authStatus,
      uid: this.uid,
      pendingQueueCount: this.pendingQueueCount,
      lastError: this.lastError
    };
  }
}
