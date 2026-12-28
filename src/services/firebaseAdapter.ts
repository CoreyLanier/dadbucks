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
import { STARTER_CHORES, STARTER_REWARDS } from '../data/starterTemplates';
import { checkRewardEligibility, computeKidBalances } from '../engine/balances';
import {
  evaluateDeadline,
  getChoreClaimId,
  getChorePeriodKey,
  getRoomDateKey
} from '../engine/chores';
import { computeUpdatedStreak, evaluateNewBadges } from '../engine/gamification';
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
  Chore,
  CloudSnapshot,
  CustomGoal,
  KidRequestType,
  LedgerEntry,
  LedgerEntryType,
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
  removeQueuedMutation
} from './offlineStore';

const MAX_SNAPSHOTS = 10;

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
          createdAt: Date.now()
        });
        this.pendingQueueCount = (await listQueuedMutations(this.roomId)).length;
        return;
      }
      throw err;
    }
  }

  async syncNow(): Promise<void> {
    if (!this.roomId) return;
    const { db } = await this.ensureSignedIn();
    const queued = await listQueuedMutations(this.roomId);
    for (const item of queued) {
      await update(ref(db, this.roomPath()), item.updates);
      await removeQueuedMutation(item.id);
    }
    this.pendingQueueCount = (await listQueuedMutations(this.roomId)).length;
    const snap = await get(ref(db, `${this.roomPath()}/data`));
    if (snap.exists()) {
      this.cachedData = normalizeRoomData(snap.val() as Partial<RoomData>);
      await cacheRoomData(this.roomId, this.cachedData);
    }
    void db;
  }

  private alertUpdate(alert: Omit<AlertEvent, 'id' | 'createdAt'>): Record<string, unknown> {
    const id = generateId('alert');
    return {
      [`alerts/${id}`]: stripUndefined({
        ...alert,
        id,
        createdAt: Date.now(),
        fromUid: this.uid ?? undefined
      })
    };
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
        rewards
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

  async updateSettings(patch: Partial<RoomSettings>): Promise<void> {
    const next = { ...this.getData().settings, ...patch };
    await this.applyUpdate({ updatedAt: Date.now(), 'data/settings': next });
  }

  async addKid(input: { name: string; avatar: string; color: string }): Promise<string> {
    const data = this.getData();
    const kidId = generateId('kid');
    const nextOrder = [...data.kidOrder, kidId];
    await this.applyUpdate({
      updatedAt: Date.now(),
      'data/kidOrder': nextOrder,
      [`data/kids/${kidId}`]: {
        id: kidId,
        name: input.name.trim(),
        avatar: input.avatar,
        color: input.color,
        streakCurrent: 0,
        streakBest: 0,
        badges: {}
      }
    });
    return kidId;
  }

  async updateKidProfile(
    kidId: string,
    patch: { name?: string; avatar?: string; color?: string }
  ): Promise<void> {
    const updates: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.name !== undefined) updates[`data/kids/${kidId}/name`] = patch.name.trim();
    if (patch.avatar !== undefined) updates[`data/kids/${kidId}/avatar`] = patch.avatar;
    if (patch.color !== undefined) updates[`data/kids/${kidId}/color`] = patch.color;
    await this.applyUpdate(updates);
  }

  async removeKid(kidId: string): Promise<void> {
    const data = this.getData();
    await this.applyUpdate({
      updatedAt: Date.now(),
      [`data/kids/${kidId}`]: null,
      'data/kidOrder': data.kidOrder.filter((id) => id !== kidId)
    });
  }

  async upsertChore(
    chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    const data = this.getData();
    const id = chore.id || generateId('chore');
    const payload: Chore = {
      ...chore,
      id,
      valueDb: Math.max(1, Math.round(chore.valueDb)),
      onTimeBonusDb: Math.max(0, Math.round(chore.onTimeBonusDb ?? 0)),
      latePenaltyDb: Math.max(0, Math.round(chore.latePenaltyDb ?? 0)),
      createdAt: chore.createdAt ?? data.chores[id]?.createdAt ?? Date.now()
    };
    await this.applyUpdate({ updatedAt: Date.now(), [`data/chores/${id}`]: payload });
    return id;
  }

  async archiveChore(choreId: string, archived: boolean): Promise<void> {
    await this.applyUpdate({ updatedAt: Date.now(), [`data/chores/${choreId}/archived`]: archived });
  }

  async deleteChore(choreId: string): Promise<void> {
    await this.applyUpdate({ updatedAt: Date.now(), [`data/chores/${choreId}`]: null });
  }

  async claimBounty(choreId: string, kidId: string): Promise<void> {
    const data = this.getData();
    const chore = data.chores[choreId];
    if (!chore || chore.assignmentType !== 'bounty') throw new Error('Bounty not found.');
    const nowMs = Date.now();
    const periodKey = getChorePeriodKey(chore, nowMs, data.settings.timeZone);
    const claimId = getChoreClaimId(chore, periodKey, kidId);
    const existing = data.choreClaims[claimId];
    if (existing && existing.status !== 'rejected' && existing.kidId !== kidId) {
      throw new Error('This bounty was already claimed.');
    }
    const kidName = data.kids[kidId]?.name ?? 'Kid';
    await this.applyUpdate({
      [`data/choreClaims/${claimId}`]: {
        id: claimId,
        choreId,
        periodKey,
        kidId,
        status: 'claimed',
        claimedAt: nowMs
      },
      ...this.alertUpdate({
        type: 'bounty_claimed',
        targetRole: 'parent',
        kidId,
        title: `${kidName} claimed ${chore.title}`,
        body: `${chore.valueDb} DB bounty is in progress.`
      })
    });
  }

  async submitChore(
    choreId: string,
    kidId: string,
    kidNote?: string
  ): Promise<{ autoApproved: boolean; awardedDb?: number; newBadges: string[] }> {
    const data = this.getData();
    const chore = data.chores[choreId];
    if (!chore) throw new Error('Chore not found.');
    const nowMs = Date.now();
    const tz = data.settings.timeZone;
    const periodKey = getChorePeriodKey(chore, nowMs, tz);
    const claimId = getChoreClaimId(chore, periodKey, kidId);
    const deadline = evaluateDeadline(chore, nowMs, tz);
    if (deadline.status === 'expired') throw new Error('This hard-deadline chore has expired.');
    const wasOnTime = deadline.hasDeadline && (deadline.status === 'upcoming' || deadline.status === 'due_soon');
    const kidName = data.kids[kidId]?.name ?? 'Kid';

    if (chore.autoApprove) {
      const awardedDb = deadline.effectiveValueDb;
      const txId = generateId('tx');
      await this.applyUpdate({
        [`data/choreClaims/${claimId}`]: {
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
        },
        [`data/ledger/${txId}`]: {
          id: txId,
          kidId,
          type: 'chore_earned',
          amountDb: awardedDb,
          note: chore.title,
          relatedId: claimId,
          createdAt: nowMs,
          createdBy: 'auto'
        },
        ...this.alertUpdate({
          type: 'chore_approved',
          targetRole: 'kid',
          kidId,
          title: `Auto-approved: +${awardedDb} DB!`,
          body: chore.title,
          celebrate: true
        })
      });
      return { autoApproved: true, awardedDb, newBadges: [] };
    }

    await this.applyUpdate({
      [`data/choreClaims/${claimId}`]: {
        id: claimId,
        choreId,
        periodKey,
        kidId,
        status: 'pending_approval',
        kidNote: kidNote?.trim() || undefined,
        claimedAt: data.choreClaims[claimId]?.claimedAt ?? nowMs,
        submittedAt: nowMs,
        wasOnTime
      },
      ...this.alertUpdate({
        type: 'chore_submitted',
        targetRole: 'parent',
        kidId,
        title: `${kidName} finished ${chore.title}`,
        body: kidNote?.trim() || 'Waiting for approval.'
      })
    });
    return { autoApproved: false, newBadges: [] };
  }

  async resolveChoreClaim(
    claimId: string,
    action: 'approve' | 'reject',
    options?: { awardedDb?: number; feedback?: string }
  ): Promise<{ newBadges: string[] }> {
    const data = this.getData();
    const claim = data.choreClaims[claimId];
    if (!claim) throw new Error('Claim not found.');
    const chore = data.chores[claim.choreId];
    const title = chore?.title ?? 'Chore';
    const nowMs = Date.now();
    const tz = data.settings.timeZone;

    if (action === 'reject') {
      await this.applyUpdate({
        updatedAt: Date.now(),
        [`data/choreClaims/${claimId}`]: {
          ...claim,
          status: 'rejected',
          parentFeedback: options?.feedback?.trim() || 'Please double-check and try again.',
          resolvedAt: nowMs
        },
        ...this.alertUpdate({
          type: 'chore_rejected',
          targetRole: 'kid',
          kidId: claim.kidId,
          title: `Redo requested: ${title}`,
          body: options?.feedback?.trim() || 'Check feedback and resubmit.'
        })
      });
      return { newBadges: [] };
    }

    const fallbackAward = chore ? evaluateDeadline(chore, claim.submittedAt ?? nowMs, tz).effectiveValueDb : 1;
    const awardedDb = Math.max(0, Math.round(options?.awardedDb ?? fallbackAward));
    const updates: Record<string, unknown> = {
      updatedAt: nowMs,
      [`data/choreClaims/${claimId}`]: {
        ...claim,
        status: 'approved',
        parentFeedback: options?.feedback?.trim() || undefined,
        resolvedAt: nowMs,
        awardedDb
      }
    };
    const simData = structuredClone(data);
    if (awardedDb > 0) {
      const txId = generateId('tx');
      const entry: LedgerEntry = {
        id: txId,
        kidId: claim.kidId,
        type: 'chore_earned',
        amountDb: awardedDb,
        note: title,
        relatedId: claimId,
        createdAt: nowMs,
        createdBy: 'parent'
      };
      updates[`data/ledger/${txId}`] = entry;
      simData.ledger[txId] = entry;
    }

    const kid = simData.kids[claim.kidId];
    let newBadges: string[] = [];
    if (kid) {
      const streak = computeUpdatedStreak(kid, getRoomDateKey(nowMs, tz));
      updates[`data/kids/${kid.id}/streakCurrent`] = streak.streakCurrent;
      updates[`data/kids/${kid.id}/streakBest`] = streak.streakBest;
      updates[`data/kids/${kid.id}/lastChoreDate`] = streak.lastChoreDate;
      newBadges = evaluateNewBadges(simData, kid.id, {
        wasOnTime: claim.wasOnTime,
        wasBounty: chore?.assignmentType === 'bounty',
        streakOverride: streak.streakCurrent,
        nowMs
      });
      for (const b of newBadges) updates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
    }

    Object.assign(
      updates,
      this.alertUpdate({
        type: 'chore_approved',
        targetRole: 'kid',
        kidId: claim.kidId,
        title: `Approved! +${awardedDb} DB`,
        body: title,
        celebrate: true
      })
    );
    await this.applyUpdate(updates);
    return { newBadges };
  }

  async parentDirectCompleteChore(
    choreId: string,
    kidId: string,
    awardedDb?: number,
    note?: string
  ): Promise<{ newBadges: string[] }> {
    const data = this.getData();
    const chore = data.chores[choreId];
    if (!chore) throw new Error('Chore not found.');
    const nowMs = Date.now();
    const tz = data.settings.timeZone;
    const periodKey = getChorePeriodKey(chore, nowMs, tz);
    const claimId = getChoreClaimId(chore, periodKey, kidId);
    const deadline = evaluateDeadline(chore, nowMs, tz);
    const amount = Math.max(0, Math.round(awardedDb ?? (deadline.status === 'expired' ? chore.valueDb : deadline.effectiveValueDb)));
    const wasOnTime = deadline.hasDeadline && (deadline.status === 'upcoming' || deadline.status === 'due_soon');

    const updates: Record<string, unknown> = {
      updatedAt: nowMs,
      [`data/choreClaims/${claimId}`]: {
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
      }
    };
    const simData = structuredClone(data);
    if (amount > 0) {
      const txId = generateId('tx');
      const entry: LedgerEntry = {
        id: txId,
        kidId,
        type: 'chore_earned',
        amountDb: amount,
        note: note?.trim() ? `${chore.title} — ${note.trim()}` : chore.title,
        relatedId: claimId,
        createdAt: nowMs,
        createdBy: 'parent'
      };
      updates[`data/ledger/${txId}`] = entry;
      simData.ledger[txId] = entry;
    }

    const kid = simData.kids[kidId];
    let newBadges: string[] = [];
    if (kid) {
      const streak = computeUpdatedStreak(kid, getRoomDateKey(nowMs, tz));
      updates[`data/kids/${kid.id}/streakCurrent`] = streak.streakCurrent;
      updates[`data/kids/${kid.id}/streakBest`] = streak.streakBest;
      updates[`data/kids/${kid.id}/lastChoreDate`] = streak.lastChoreDate;
      newBadges = evaluateNewBadges(simData, kid.id, {
        wasOnTime,
        wasBounty: chore.assignmentType === 'bounty',
        streakOverride: streak.streakCurrent,
        nowMs
      });
      for (const b of newBadges) updates[`data/kids/${kid.id}/badges/${b}`] = nowMs;
    }
    Object.assign(
      updates,
      this.alertUpdate({
        type: 'chore_approved',
        targetRole: 'kid',
        kidId,
        title: `Chore credited: +${amount} DB!`,
        body: chore.title,
        celebrate: true
      })
    );
    await this.applyUpdate(updates);
    return { newBadges };
  }

  async upsertReward(
    reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<string> {
    const data = this.getData();
    const id = reward.id || generateId('rew');
    const payload: RewardItem = {
      ...reward,
      id,
      costDb: Math.max(1, Math.round(reward.costDb)),
      createdAt: reward.createdAt ?? data.rewards[id]?.createdAt ?? Date.now()
    };
    await this.applyUpdate({ updatedAt: Date.now(), [`data/rewards/${id}`]: payload });
    return id;
  }

  async deleteReward(rewardId: string): Promise<void> {
    await this.applyUpdate({ updatedAt: Date.now(), [`data/rewards/${rewardId}`]: null });
  }

  async requestRedemption(rewardId: string, kidId: string, kidNote?: string): Promise<void> {
    const data = this.getData();
    const reward = data.rewards[rewardId];
    if (!reward) throw new Error('Reward not found.');
    const nowMs = Date.now();
    const elig = checkRewardEligibility(data, kidId, reward, nowMs);
    if (!elig.eligible) throw new Error(elig.reason || 'Cannot redeem right now.');
    const reqId = generateId('red');
    const kidName = data.kids[kidId]?.name ?? 'Kid';
    await this.applyUpdate({
      [`data/redemptions/${reqId}`]: {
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
      },
      ...this.alertUpdate({
        type: 'redemption_requested',
        targetRole: 'parent',
        kidId,
        title: `${kidName} wants ${reward.title}`,
        body: `${reward.costDb} DB reserved pending approval.`
      })
    });
  }

  async resolveRedemption(
    redemptionId: string,
    action: 'approve' | 'fulfill' | 'decline',
    parentNote?: string
  ): Promise<void> {
    const data = this.getData();
    const red = data.redemptions[redemptionId];
    if (!red) throw new Error('Redemption not found.');
    const nowMs = Date.now();

    if (action === 'decline') {
      await this.applyUpdate({
        updatedAt: nowMs,
        [`data/redemptions/${redemptionId}`]: {
          ...red,
          status: 'declined',
          parentNote: parentNote?.trim() || undefined,
          resolvedAt: nowMs
        },
        ...this.alertUpdate({
          type: 'redemption_declined',
          targetRole: 'kid',
          kidId: red.kidId,
          title: `Refunded: ${red.rewardTitle}`,
          body: parentNote?.trim() || `${red.costDb} DB returned to your wallet.`
        })
      });
      return;
    }

    const alreadyDebited = red.status === 'approved' || red.status === 'fulfilled';
    const updates: Record<string, unknown> = {
      updatedAt: nowMs,
      [`data/redemptions/${redemptionId}`]: {
        ...red,
        status: action === 'fulfill' ? 'fulfilled' : 'approved',
        parentNote: parentNote?.trim() || red.parentNote,
        resolvedAt: red.resolvedAt ?? nowMs,
        fulfilledAt: action === 'fulfill' ? nowMs : red.fulfilledAt
      }
    };
    if (!alreadyDebited) {
      const txId = generateId('tx');
      updates[`data/ledger/${txId}`] = {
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
    Object.assign(
      updates,
      this.alertUpdate({
        type: action === 'fulfill' ? 'redemption_fulfilled' : 'redemption_approved',
        targetRole: 'kid',
        kidId: red.kidId,
        title: action === 'fulfill' ? `Enjoy: ${red.rewardTitle}!` : `Approved: ${red.rewardTitle}`,
        body: `${red.costDb} DB redeemed.`,
        celebrate: true
      })
    );
    await this.applyUpdate(updates);
  }

  async addManualLedgerEntry(input: {
    kidId: string;
    type: Extract<LedgerEntryType, 'bonus' | 'gift' | 'fine' | 'custom_spend' | 'iou_repay'>;
    amountDb: number;
    note: string;
  }): Promise<void> {
    const data = this.getData();
    const amount = Math.max(1, Math.round(input.amountDb));
    const nowMs = Date.now();
    const isDebit = input.type === 'fine' || input.type === 'custom_spend' || input.type === 'iou_repay';
    if (isDebit && !data.settings.allowNegativeBalance) {
      const bal = computeKidBalances(data, input.kidId, nowMs, data.settings.timeZone);
      if (bal.availableDb - amount < 0) {
        throw new Error('This would drop the balance below 0 DB.');
      }
    }
    const txId = generateId('tx');
    const entry: LedgerEntry = {
      id: txId,
      kidId: input.kidId,
      type: input.type,
      amountDb: amount,
      note: input.note.trim() || input.type,
      createdAt: nowMs,
      createdBy: 'parent'
    };
    const updates: Record<string, unknown> = {
      updatedAt: nowMs,
      [`data/ledger/${txId}`]: entry,
      ...this.alertUpdate({
        type: isDebit ? 'fine' : 'bonus',
        targetRole: 'kid',
        kidId: input.kidId,
        title: `${isDebit ? '−' : '+'}${amount} DB`,
        body: entry.note,
        celebrate: !isDebit
      })
    };
    await this.applyUpdate(updates);
  }

  async editLedgerEntry(
    entryId: string,
    patch: Partial<Pick<LedgerEntry, 'type' | 'amountDb' | 'note'>>
  ): Promise<void> {
    const updates: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.type !== undefined) updates[`data/ledger/${entryId}/type`] = patch.type;
    if (patch.amountDb !== undefined) updates[`data/ledger/${entryId}/amountDb`] = Math.max(1, Math.round(patch.amountDb));
    if (patch.note !== undefined) updates[`data/ledger/${entryId}/note`] = patch.note.trim();
    await this.applyUpdate(updates);
  }

  async deleteLedgerEntry(entryId: string): Promise<void> {
    await this.applyUpdate({ updatedAt: Date.now(), [`data/ledger/${entryId}`]: null });
  }

  async createKidRequest(input: {
    type: KidRequestType;
    fromKidId: string;
    toKidId?: string;
    amountDb: number;
    note: string;
  }): Promise<void> {
    const data = this.getData();
    const amount = Math.max(1, Math.round(input.amountDb));
    const nowMs = Date.now();
    if (input.type === 'transfer') {
      if (!input.toKidId || input.toKidId === input.fromKidId) {
        throw new Error('Choose a sibling to send Dadbucks to.');
      }
      const bal = computeKidBalances(data, input.fromKidId, nowMs, data.settings.timeZone);
      if (bal.availableDb < amount) {
        throw new Error(`Not enough available DB (${bal.availableDb} DB available).`);
      }
    }
    const reqId = generateId('req');
    const fromName = data.kids[input.fromKidId]?.name ?? 'Kid';
    const toName = input.toKidId ? data.kids[input.toKidId]?.name ?? 'Sibling' : '';
    await this.applyUpdate({
      [`data/requests/${reqId}`]: {
        id: reqId,
        type: input.type,
        fromKidId: input.fromKidId,
        toKidId: input.toKidId,
        amountDb: amount,
        note: input.note.trim() || (input.type === 'transfer' ? `To ${toName}` : 'IOU Request'),
        status: 'pending',
        createdAt: nowMs
      },
      ...this.alertUpdate({
        type: 'request_created',
        targetRole: 'parent',
        kidId: input.fromKidId,
        title:
          input.type === 'transfer'
            ? `${fromName} wants to send ${amount} DB to ${toName}`
            : `${fromName} asked for a ${amount} DB IOU`,
        body: input.note.trim() || 'Waiting for approval.'
      })
    });
  }

  async resolveKidRequest(
    requestId: string,
    action: 'approve' | 'decline',
    parentNote?: string
  ): Promise<void> {
    const data = this.getData();
    const req = data.requests[requestId];
    if (!req) throw new Error('Request not found.');
    const nowMs = Date.now();
    if (action === 'decline') {
      await this.applyUpdate({
        updatedAt: nowMs,
        [`data/requests/${requestId}`]: {
          ...req,
          status: 'declined',
          parentNote: parentNote?.trim() || undefined,
          resolvedAt: nowMs
        },
        ...this.alertUpdate({
          type: 'request_declined',
          targetRole: 'kid',
          kidId: req.fromKidId,
          title: req.type === 'transfer' ? 'Transfer declined' : 'IOU declined',
          body: parentNote?.trim() || 'No Dadbucks changed.'
        })
      });
      return;
    }

    const updates: Record<string, unknown> = {
      updatedAt: nowMs,
      [`data/requests/${requestId}`]: {
        ...req,
        status: 'approved',
        parentNote: parentNote?.trim() || undefined,
        resolvedAt: nowMs
      }
    };
    if (req.type === 'transfer' && req.toKidId) {
      const outId = generateId('tx');
      const inId = generateId('tx');
      const toName = data.kids[req.toKidId]?.name ?? 'Sibling';
      const fromName = data.kids[req.fromKidId]?.name ?? 'Sibling';
      updates[`data/ledger/${outId}`] = {
        id: outId,
        kidId: req.fromKidId,
        type: 'transfer_out',
        amountDb: req.amountDb,
        note: `Sent to ${toName}: ${req.note}`,
        relatedId: requestId,
        createdAt: nowMs,
        createdBy: 'parent'
      };
      updates[`data/ledger/${inId}`] = {
        id: inId,
        kidId: req.toKidId,
        type: 'transfer_in',
        amountDb: req.amountDb,
        note: `From ${fromName}: ${req.note}`,
        relatedId: requestId,
        createdAt: nowMs,
        createdBy: 'parent'
      };
      updates[`data/kids/${req.fromKidId}/badges/generous_sibling`] = nowMs;
    } else if (req.type === 'iou') {
      const advId = generateId('tx');
      updates[`data/ledger/${advId}`] = {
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
    Object.assign(
      updates,
      this.alertUpdate({
        type: 'request_approved',
        targetRole: 'kid',
        kidId: req.fromKidId,
        title: req.type === 'transfer' ? `Transfer sent: ${req.amountDb} DB` : `IOU approved: +${req.amountDb} DB`,
        body: req.note,
        celebrate: req.type === 'iou'
      })
    );
    await this.applyUpdate(updates);
  }

  async setKidGoal(
    kidId: string,
    input: { activeGoalId?: string | null; customGoal?: CustomGoal | null }
  ): Promise<void> {
    const updates: Record<string, unknown> = {};
    if (input.activeGoalId !== undefined) {
      updates[`data/kids/${kidId}/activeGoalId`] = input.activeGoalId || null;
      if (input.activeGoalId) updates[`data/kids/${kidId}/customGoal`] = null;
    }
    if (input.customGoal !== undefined) {
      updates[`data/kids/${kidId}/customGoal`] = input.customGoal || null;
      if (input.customGoal) updates[`data/kids/${kidId}/activeGoalId`] = null;
    }
    await this.applyUpdate(updates);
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
