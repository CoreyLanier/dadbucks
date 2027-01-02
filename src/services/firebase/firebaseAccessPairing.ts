import { signInAnonymously, type Auth } from 'firebase/auth';
import {
  get,
  onValue,
  ref,
  set,
  type Database,
  type Unsubscribe
} from 'firebase/database';
import { sanitizeRoomId } from '../../engine/normalize';
import type {
  ApprovedKidDevice,
  ApprovedParent,
  KidAccessConfig,
  KidAuthMethod,
  ParentAccessState,
  ParentProfileRecord,
  PendingDevice,
  PendingParent,
  SessionState
} from '../../types/dadbucks';
import { isPermissionDeniedError } from './firebaseHelpers';

export async function runKidDevicePairingFlow(params: {
  roomId: string;
  label: string;
  auth: Auth;
  db: Database;
  onUidResolved: (uid: string) => void;
  onRoomApproved: (cleanId: string, session: SessionState) => void;
  onError: (message: string) => void;
}): Promise<() => void> {
  const cleanId = sanitizeRoomId(params.roomId);
  if (cleanId.length < 3) throw new Error('Enter a valid Room ID.');
  const cleanLabel = params.label.trim().slice(0, 60) || 'Kid device';

  await params.auth.authStateReady();
  let uid: string;
  if (params.auth.currentUser && params.auth.currentUser.isAnonymous) {
    uid = params.auth.currentUser.uid;
  } else if (params.auth.currentUser && !params.auth.currentUser.isAnonymous) {
    throw new Error(
      'You are signed in as a parent on this browser. Sign out first to pair it as a kid device.'
    );
  } else {
    const cred = await signInAnonymously(params.auth);
    uid = cred.user.uid;
  }
  params.onUidResolved(uid);

  const roomPath = `rooms/${cleanId}`;
  const existing = await get(ref(params.db, `${roomPath}/kidUids/${uid}`));
  if (existing.exists()) {
    const val = existing.val() as { kidId: string };
    params.onRoomApproved(cleanId, {
      mode: 'firebase',
      roomId: cleanId,
      role: 'kid',
      kidId: val.kidId
    });
    return () => {};
  }

  const pendingSnap = await get(ref(params.db, `${roomPath}/pendingDevices/${uid}`));
  if (!pendingSnap.exists()) {
    await set(ref(params.db, `${roomPath}/pendingDevices/${uid}`), {
      label: cleanLabel,
      authMethod: 'anonymous',
      createdAt: Date.now()
    });
  }

  const unsub = onValue(
    ref(params.db, `${roomPath}/kidUids/${uid}`),
    (snap) => {
      if (snap.exists()) {
        const val = snap.val() as { kidId?: string };
        if (val?.kidId) {
          unsub();
          params.onRoomApproved(cleanId, {
            mode: 'firebase',
            roomId: cleanId,
            role: 'kid',
            kidId: val.kidId
          });
        }
      }
    },
    (err) => params.onError(err.message)
  );
  return unsub;
}

export async function runKidGooglePairingFlow(params: {
  roomId: string;
  label: string;
  uid: string;
  email: string | null;
  db: Database;
  onRoomApproved: (cleanId: string, session: SessionState) => void;
  onError: (message: string) => void;
}): Promise<() => void> {
  const cleanId = sanitizeRoomId(params.roomId);
  if (cleanId.length < 3) throw new Error('Enter a valid Room ID.');
  const fallbackLabel = params.email ? params.email.split('@')[0] : 'Kid Google account';
  const cleanLabel = params.label.trim().slice(0, 60) || fallbackLabel.slice(0, 60) || 'Kid Google account';
  const cleanEmail = (params.email ?? '').trim().toLowerCase().slice(0, 120);

  const roomPath = `rooms/${cleanId}`;
  const existing = await get(ref(params.db, `${roomPath}/kidUids/${params.uid}`));
  if (existing.exists()) {
    const val = existing.val() as { kidId: string };
    params.onRoomApproved(cleanId, {
      mode: 'firebase',
      roomId: cleanId,
      role: 'kid',
      kidId: val.kidId
    });
    return () => {};
  }

  const pendingSnap = await get(ref(params.db, `${roomPath}/pendingDevices/${params.uid}`));
  if (!pendingSnap.exists()) {
    await set(ref(params.db, `${roomPath}/pendingDevices/${params.uid}`), {
      label: cleanLabel,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      authMethod: 'google',
      createdAt: Date.now()
    });
  }

  const unsub = onValue(
    ref(params.db, `${roomPath}/kidUids/${params.uid}`),
    (snap) => {
      if (snap.exists()) {
        const val = snap.val() as { kidId?: string };
        if (val?.kidId) {
          unsub();
          params.onRoomApproved(cleanId, {
            mode: 'firebase',
            roomId: cleanId,
            role: 'kid',
            kidId: val.kidId
          });
        }
      }
    },
    (err) => params.onError(err.message)
  );
  return unsub;
}

export async function runCoParentRequestFlow(params: {
  roomId: string;
  label: string;
  uid: string;
  email: string | null;
  db: Database;
  openRoomAsParent: (cleanId: string) => Promise<SessionState>;
  onApproved: (session: SessionState) => void;
  onError: (message: string) => void;
}): Promise<() => void> {
  const cleanId = sanitizeRoomId(params.roomId);
  if (cleanId.length < 3) throw new Error('Enter a valid Room ID.');

  const fallbackLabel = params.email ? params.email.split('@')[0] : 'Co-Parent';
  const cleanLabel = params.label.trim().slice(0, 60) || fallbackLabel.slice(0, 60) || 'Co-Parent';
  const roomPath = `rooms/${cleanId}`;

  let existingParent;
  try {
    existingParent = await get(ref(params.db, `${roomPath}/parentUids/${params.uid}`));
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new Error(
        `Permission denied checking access for room "${cleanId}". Make sure the latest database.rules.json is published.`
      );
    }
    throw err;
  }
  if (existingParent.exists() && existingParent.val() === true) {
    const session = await params.openRoomAsParent(cleanId);
    params.onApproved(session);
    return () => {};
  }

  let pendingSnap;
  try {
    pendingSnap = await get(ref(params.db, `${roomPath}/pendingParents/${params.uid}`));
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
      await set(ref(params.db, `${roomPath}/pendingParents/${params.uid}`), {
        email: (params.email ?? '').trim().slice(0, 120),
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
    ref(params.db, `${roomPath}/parentUids/${params.uid}`),
    (snap) => {
      if (resolved) return;
      if (snap.exists() && snap.val() === true) {
        resolved = true;
        unsub();
        void params
          .openRoomAsParent(cleanId)
          .then((session) => params.onApproved(session))
          .catch((err) => params.onError(err instanceof Error ? err.message : String(err)));
      }
    },
    (err) => {
      if (resolved) return;
      if (isPermissionDeniedError(err)) {
        params.onError(`Permission denied watching co-parent approval for room "${cleanId}".`);
      } else {
        params.onError(err.message);
      }
    }
  );

  return () => {
    resolved = true;
    unsub();
  };
}

export function subscribeParentsFlow(params: {
  roomPath: string;
  ensureParentSignedIn: () => Promise<{ uid: string; email: string | null; db: Database }>;
  onOwnerUidChange: (ownerUid: string | null) => void;
  onCurrentParentLabelChange: (label: string) => void;
  onUpdate: (state: ParentAccessState) => void;
}): () => void {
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

    params.onUpdate({
      ownerUid,
      currentUid,
      isOwner: Boolean(ownerUid && currentUid && ownerUid === currentUid),
      pending: ownerUid === currentUid ? pending : [],
      approved
    });
  };

  void (async () => {
    try {
      const { uid, db } = await params.ensureParentSignedIn();
      if (cancelled) return;
      currentUid = uid;

      unsubs.push(
        onValue(ref(db, `${params.roomPath}/ownerUid`), (snap) => {
          ownerUid = snap.exists() ? String(snap.val()) : null;
          params.onOwnerUidChange(ownerUid);
          if (ownerUid && ownerUid === currentUid && !pendingUnsub) {
            pendingUnsub = onValue(ref(db, `${params.roomPath}/pendingParents`), (pSnap) => {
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
        onValue(ref(db, `${params.roomPath}/parentUids`), (snap) => {
          parentUids = (snap.val() as Record<string, boolean>) ?? {};
          emit();
        })
      );

      unsubs.push(
        onValue(ref(db, `${params.roomPath}/parentProfiles`), (snap) => {
          profiles = (snap.val() as Record<string, ParentProfileRecord>) ?? {};
          if (currentUid && profiles[currentUid]?.label) {
            params.onCurrentParentLabelChange(profiles[currentUid].label);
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

export function subscribeDevicesFlow(params: {
  roomPath: string;
  ensureParentSignedIn: () => Promise<{ uid: string; email: string | null; db: Database }>;
  onUpdate: (pending: PendingDevice[], approved: ApprovedKidDevice[]) => void;
}): () => void {
  let pending: PendingDevice[] = [];
  let approved: ApprovedKidDevice[] = [];
  const unsubs: Unsubscribe[] = [];
  let cancelled = false;

  void (async () => {
    try {
      const { db } = await params.ensureParentSignedIn();
      if (cancelled) return;
      unsubs.push(
        onValue(ref(db, `${params.roomPath}/pendingDevices`), (snap) => {
          const raw =
            (snap.val() as Record<
              string,
              { label: string; email?: string; authMethod?: 'anonymous' | 'google'; createdAt: number }
            >) ?? {};
          pending = Object.entries(raw)
            .map(([uid, v]) => ({
              uid,
              label: v.label,
              email: v.email,
              authMethod: v.authMethod,
              createdAt: v.createdAt
            }))
            .sort((a, b) => b.createdAt - a.createdAt);
          params.onUpdate(pending, approved);
        })
      );
      unsubs.push(
        onValue(ref(db, `${params.roomPath}/kidUids`), (snap) => {
          const raw =
            (snap.val() as Record<
              string,
              {
                kidId: string;
                label?: string;
                email?: string;
                authMethod?: KidAuthMethod;
                approvedAt?: number;
              }
            >) ?? {};
          approved = Object.entries(raw).map(([uid, v]) => ({
            uid,
            kidId: v.kidId,
            label: v.label,
            email: v.email,
            authMethod: v.authMethod,
            approvedAt: v.approvedAt
          }));
          params.onUpdate(pending, approved);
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

export function subscribeKidAccessFlow(params: {
  roomPath: string;
  ensureParentSignedIn: () => Promise<{ uid: string; email: string | null; db: Database }>;
  onUpdate: (access: Record<string, KidAccessConfig>) => void;
}): () => void {
  let unsub: Unsubscribe | null = null;
  let cancelled = false;

  void (async () => {
    try {
      const { db } = await params.ensureParentSignedIn();
      if (cancelled) return;
      unsub = onValue(ref(db, `${params.roomPath}/kidAccess`), (snap) => {
        const raw = (snap.val() as Record<string, KidAccessConfig>) ?? {};
        params.onUpdate(raw);
      });
    } catch {
      // Not signed in as parent
    }
  })();

  return () => {
    cancelled = true;
    if (unsub) unsub();
  };
}
