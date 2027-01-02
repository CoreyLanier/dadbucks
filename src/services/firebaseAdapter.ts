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
  signInWithCustomToken,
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
  ENABLE_BLAZE_CALLABLES,
  RECAPTCHA_SITE_KEY,
  firebaseConfig,
  isFirebaseConfigured
} from '../config/firebase';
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
import {
  generateId,
  normalizeRoomData,
  sanitizeRoomId,
  stripUndefined
} from '../engine/normalize';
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
import type {
  CreateRoomInput,
  DiagnosticsInfo,
  RoomDataAdapter,
  SyncStatus
} from './dataAdapter';
import { BlazeCallableClient } from './firebase/blazeCallables';
import {
  runCoParentRequestFlow,
  runKidDevicePairingFlow,
  runKidGooglePairingFlow,
  subscribeDevicesFlow,
  subscribeKidAccessFlow,
  subscribeParentsFlow
} from './firebase/firebaseAccessPairing';
import { hashKidPin } from '../utils/pin';
import {
  buildCloudSnapshotUpdates,
  buildInitialRoomDocument,
  buildPrunedAlertUpdates,
  isPermissionDeniedError,
  parseRoomBackupJson,
  serializeRoomBackupJson,
  summarizeUpdates,
  uploadProofPhotoToStorage
} from './firebase/firebaseHelpers';
import {
  cacheRoomData,
  enqueueMutation,
  listQueuedMutations,
  loadCachedRoomData,
  removeQueuedMutation,
  updateQueuedMutation
} from './offlineStore';
import { registerDevicePushToken } from './pushService';

export interface FirebaseRoomAdapterOptions {
  enableBlazeCallables?: boolean;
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
  private readonly blazeCallables: BlazeCallableClient;

  constructor(options?: FirebaseRoomAdapterOptions) {
    this.blazeCallables = new BlazeCallableClient(
      options?.enableBlazeCallables ?? ENABLE_BLAZE_CALLABLES
    );
  }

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

    const { doc, ownerLabel } = buildInitialRoomDocument(input, uid, email);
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
    const { auth, db } = this.ensureInit();
    return runKidDevicePairingFlow({
      roomId,
      label,
      auth,
      db,
      onUidResolved: (uid) => {
        this.uid = uid;
        this.authStatus = 'ok';
      },
      onRoomApproved: (cleanId, session) => {
        this.roomId = cleanId;
        this.role = 'kid';
        onApproved(session);
      },
      onError
    });
  }

  async signInKidWithGoogle(): Promise<
    | { status: 'linked'; session: SessionState }
    | { status: 'needs_room'; user: { uid: string; email: string | null; displayName: string | null } }
  > {
    const { auth, db } = this.ensureInit();
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    const uid = cred.user.uid;
    this.uid = uid;
    this.authStatus = 'ok';

    // Fast path: check userKidRooms/{uid} directly (works even without Cloud Functions)
    try {
      const idxSnap = await get(ref(db, `userKidRooms/${uid}`));
      if (idxSnap.exists()) {
        const idx = idxSnap.val() as { roomId?: string; kidId?: string };
        if (idx.roomId && idx.kidId) {
          const checkSnap = await get(ref(db, `rooms/${idx.roomId}/kidUids/${uid}/kidId`));
          if (checkSnap.val() === idx.kidId) {
            this.roomId = idx.roomId;
            this.role = 'kid';
            return {
              status: 'linked',
              session: {
                mode: 'firebase',
                roomId: idx.roomId,
                role: 'kid',
                kidId: idx.kidId
              }
            };
          }
        }
      }
    } catch {
      // Fall through to Cloud Function lookup
    }

    // Cloud Function auto-discovery (handles pre-linked Google emails & unindexed kidUids)
    const resolved = await this.blazeCallables.tryInvoke<
      Record<string, never>,
      { found: boolean; roomId?: string; kidId?: string }
    >(this.app, 'resolveKidGoogleSignIn', {});

    if (resolved.handled && resolved.data.found && resolved.data.roomId && resolved.data.kidId) {
      this.roomId = resolved.data.roomId;
      this.role = 'kid';
      return {
        status: 'linked',
        session: {
          mode: 'firebase',
          roomId: resolved.data.roomId,
          role: 'kid',
          kidId: resolved.data.kidId
        }
      };
    }

    return {
      status: 'needs_room',
      user: {
        uid,
        email: cred.user.email,
        displayName: cred.user.displayName
      }
    };
  }

  async requestKidGoogleAccess(
    roomId: string,
    onApproved: (session: SessionState) => void,
    onError: (message: string) => void
  ): Promise<() => void> {
    const { auth, db } = this.ensureInit();
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user || user.isAnonymous) {
      throw new Error('Please sign in with Google first.');
    }
    this.uid = user.uid;
    this.authStatus = 'ok';
    return runKidGooglePairingFlow({
      roomId,
      label: user.displayName || (user.email ? user.email.split('@')[0] : 'Kid Google account'),
      uid: user.uid,
      email: user.email,
      db,
      onRoomApproved: (cleanId, session) => {
        this.roomId = cleanId;
        this.role = 'kid';
        onApproved(session);
      },
      onError
    });
  }

  async signInKidWithPin(
    roomId: string,
    pin: string,
    kidId?: string
  ): Promise<
    | { status: 'signed_in'; session: SessionState }
    | { status: 'ambiguous'; matches: Array<{ kidId: string; name: string; avatar: string }> }
  > {
    const cleanId = sanitizeRoomId(roomId);
    if (cleanId.length < 3) throw new Error('Enter a valid Room ID.');
    const cleanPin = pin.trim();
    if (!/^\d{4}$/.test(cleanPin)) throw new Error('Enter your 4-digit PIN.');

    const { auth } = this.ensureInit();
    const result = await this.blazeCallables.tryInvoke<
      { roomId: string; pin: string; kidId?: string },
      {
        ambiguous?: boolean;
        matches?: Array<{ kidId: string; name: string; avatar: string }>;
        customToken?: string;
        roomId?: string;
        kidId?: string;
      }
    >(this.app, 'signInKidWithPin', {
      roomId: cleanId,
      pin: cleanPin,
      ...(kidId ? { kidId } : {})
    });

    if (!result.handled) {
      throw new Error(
        'Kid PIN sign-in requires Cloud Functions to be deployed. Ask a parent to use Device Approval instead.'
      );
    }

    if (result.data.ambiguous && Array.isArray(result.data.matches)) {
      return { status: 'ambiguous', matches: result.data.matches };
    }

    if (!result.data.customToken || !result.data.roomId || !result.data.kidId) {
      throw new Error('Could not complete PIN sign-in. Please try again.');
    }

    const cred = await signInWithCustomToken(auth, result.data.customToken);
    this.uid = cred.user.uid;
    this.authStatus = 'ok';
    this.roomId = result.data.roomId;
    this.role = 'kid';
    return {
      status: 'signed_in',
      session: {
        mode: 'firebase',
        roomId: result.data.roomId,
        role: 'kid',
        kidId: result.data.kidId
      }
    };
  }

  async requestCoParentAccess(
    roomId: string,
    label: string,
    onApproved: (session: SessionState) => void,
    onError: (message: string) => void
  ): Promise<() => void> {
    const { uid, email, db } = await this.ensureParentSignedIn();
    return runCoParentRequestFlow({
      roomId,
      label,
      uid,
      email,
      db,
      openRoomAsParent: (cleanId) => this.openRoomAsParent(cleanId),
      onApproved,
      onError
    });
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
    // Keep kidUids/{uid} intact in RTDB so locking or accidentally tapping back
    // never permanently unpairs a kid's device or Google/PIN access. Parents can
    // explicitly revoke devices anytime from Room Settings -> Devices.
    this.roomId = '';
    this.ownerUid = null;
    this.cachedData = null;
    this.cachedAlerts = {};
  }

  subscribeParents(onUpdate: (state: ParentAccessState) => void): () => void {
    return subscribeParentsFlow({
      roomPath: this.roomPath(),
      ensureParentSignedIn: () => this.ensureParentSignedIn(),
      onOwnerUidChange: (nextOwner) => {
        this.ownerUid = nextOwner;
      },
      onCurrentParentLabelChange: (label) => {
        this.currentParentLabel = label;
      },
      onUpdate
    });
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
    return subscribeDevicesFlow({
      roomPath: this.roomPath(),
      ensureParentSignedIn: () => this.ensureParentSignedIn(),
      onUpdate
    });
  }

  async approvePendingDevice(
    uid: string,
    kidId: string,
    label: string,
    meta?: { email?: string; authMethod?: 'anonymous' | 'google' }
  ): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    const nowMs = Date.now();
    const record: Record<string, unknown> = {
      kidId,
      label: label.slice(0, 60),
      approvedAt: nowMs
    };
    if (meta?.email) record.email = meta.email.trim().toLowerCase().slice(0, 120);
    if (meta?.authMethod) record.authMethod = meta.authMethod;

    await update(ref(db, this.roomPath()), {
      [`kidUids/${uid}`]: record,
      [`pendingDevices/${uid}`]: null
    });

    // Also write userKidRooms/{uid} for zero-Room-ID auto-discovery across devices
    try {
      await set(ref(db, `userKidRooms/${uid}`), {
        roomId: this.roomId,
        kidId,
        linkedAt: nowMs
      });
    } catch {
      // Non-fatal if older database.rules.json is still published
    }
  }

  async rejectPendingDevice(uid: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    await remove(ref(db, `${this.roomPath()}/pendingDevices/${uid}`));
  }

  async revokeKidDevice(uid: string): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    await remove(ref(db, `${this.roomPath()}/kidUids/${uid}`));
    try {
      await remove(ref(db, `userKidRooms/${uid}`));
    } catch {
      // Ignore if not indexed or older rules
    }
  }

  subscribeKidAccess(onUpdate: (access: Record<string, KidAccessConfig>) => void): () => void {
    return subscribeKidAccessFlow({
      roomPath: this.roomPath(),
      ensureParentSignedIn: () => this.ensureParentSignedIn(),
      onUpdate
    });
  }

  async setKidAccessConfig(
    kidId: string,
    patch: { googleEmail?: string | null; pin?: string | null }
  ): Promise<void> {
    const { db } = await this.ensureParentSignedIn();
    const updates: Record<string, unknown> = {
      [`kidAccess/${kidId}/updatedAt`]: Date.now()
    };

    if (patch.googleEmail !== undefined) {
      const cleanEmail = (patch.googleEmail ?? '').trim().toLowerCase().slice(0, 120);
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Enter a valid Google email address.');
      }
      updates[`kidAccess/${kidId}/googleEmail`] = cleanEmail || null;
    }

    if (patch.pin !== undefined) {
      if (patch.pin === null || patch.pin === '') {
        updates[`kidAccess/${kidId}/pinHash`] = null;
      } else {
        updates[`kidAccess/${kidId}/pinHash`] = await hashKidPin(patch.pin, this.roomId, kidId);
      }
    }

    await update(ref(db, this.roomPath()), updates);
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
      const pruned = buildPrunedAlertUpdates(
        plan.alert,
        this.role,
        this.uid,
        this.cachedAlerts
      );
      this.cachedAlerts = pruned.nextCachedAlerts;
      Object.assign(updates, pruned.updates);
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
    if (!this.app) throw new Error('Firebase app is not initialized.');
    return uploadProofPhotoToStorage(this.app, this.roomId, choreId, kidId, blob);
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
    const nowMs = Date.now();
    const plan = buildResolveChoreClaimMutation(
      this.getData(),
      claimId,
      action,
      options,
      nowMs,
      this.currentActor()
    );
    const awardedDb = plan.nextData.choreClaims[claimId]?.awardedDb;
    const callableRes = await this.blazeCallables.tryInvoke<
      {
        roomId: string;
        claimId: string;
        action: 'approve' | 'reject';
        awardedDb?: number;
        feedback?: string;
        suggestedBadges?: string[];
      },
      { ok: boolean; newBadges?: string[] }
    >(this.app, 'atomicResolveChoreClaim', {
      roomId: this.roomId,
      claimId,
      action,
      awardedDb,
      feedback: options?.feedback,
      suggestedBadges: plan.result.newBadges
    });
    if (callableRes.handled) {
      this.cachedData = plan.nextData;
      return { newBadges: callableRes.data.newBadges ?? plan.result.newBadges };
    }
    return this.commitPlan(plan);
  }

  async batchApproveClaims(
    claimIds: string[]
  ): Promise<{ approvedCount: number; totalDb: number; newBadgesCount: number }> {
    const current = this.getData();
    const nowMs = Date.now();
    const plan = buildBatchApproveClaimsMutation(current, claimIds, this.currentActor(), nowMs);
    if (plan.result.approvedCount === 0) return plan.result;

    const items = claimIds
      .filter((id) => current.choreClaims[id]?.status === 'pending_approval')
      .map((id) => ({
        claimId: id,
        awardedDb: plan.nextData.choreClaims[id]?.awardedDb
      }));

    const callableRes = await this.blazeCallables.tryInvoke<
      { roomId: string; items: Array<{ claimId: string; awardedDb?: number }> },
      { ok: boolean; approvedCount: number; totalDb: number; newBadgesCount: number }
    >(this.app, 'atomicBatchApproveClaims', {
      roomId: this.roomId,
      items
    });
    if (callableRes.handled) {
      this.cachedData = plan.nextData;
      return {
        approvedCount: callableRes.data.approvedCount,
        totalDb: callableRes.data.totalDb,
        newBadgesCount: callableRes.data.newBadgesCount
      };
    }
    return this.commitPlan(plan);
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
    const plan = buildResolveRedemptionMutation(
      this.getData(),
      redemptionId,
      action,
      parentNote,
      Date.now(),
      this.currentActor()
    );
    const callableRes = await this.blazeCallables.tryInvoke<
      {
        roomId: string;
        redemptionId: string;
        action: 'approve' | 'fulfill' | 'decline';
        parentNote?: string;
      },
      { ok: boolean; debited: boolean }
    >(this.app, 'atomicResolveRedemption', {
      roomId: this.roomId,
      redemptionId,
      action,
      parentNote
    });
    if (callableRes.handled) {
      this.cachedData = plan.nextData;
      return;
    }
    await this.commitPlan(plan);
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
    const plan = buildResolveKidRequestMutation(
      this.getData(),
      requestId,
      action,
      parentNote,
      Date.now(),
      this.currentActor()
    );
    const callableRes = await this.blazeCallables.tryInvoke<
      {
        roomId: string;
        requestId: string;
        action: 'approve' | 'decline';
        parentNote?: string;
      },
      { ok: boolean }
    >(this.app, 'atomicResolveKidRequest', {
      roomId: this.roomId,
      requestId,
      action,
      parentNote
    });
    if (callableRes.handled) {
      this.cachedData = plan.nextData;
      return;
    }
    await this.commitPlan(plan);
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
    const { snap, updates } = buildCloudSnapshotUpdates(
      this.getData(),
      this.cachedSnapshots,
      label,
      trigger
    );
    await this.applyUpdate(updates);
    return snap;
  }

  async restoreCloudSnapshot(snapshotId: string): Promise<void> {
    const target = this.cachedSnapshots[snapshotId];
    if (!target) throw new Error('Snapshot not found.');
    await this.saveCloudSnapshot('Before Restore Safety Backup', 'pre_restore');
    await this.applyUpdate({
      updatedAt: Date.now(),
      data: normalizeRoomData(target.data)
    });
  }

  async exportRoomJson(): Promise<string> {
    return serializeRoomBackupJson(this.getData());
  }

  async importRoomJson(jsonText: string): Promise<void> {
    const normalized = parseRoomBackupJson(jsonText);
    await this.saveCloudSnapshot('Before JSON Import Backup', 'pre_import');
    await this.applyUpdate({ updatedAt: Date.now(), data: normalized });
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
