import type { FirebaseApp } from 'firebase/app';
import { FAMILY_QUEST_PRESETS, STARTER_CHORES, STARTER_REWARDS } from '../../data/starterTemplates';
import { getRoomWeekKey } from '../../engine/chores';
import type { PhotoProofPayload } from '../../engine/mutations';
import {
  defaultSettings,
  generateId,
  normalizeRoomData,
  stripUndefined
} from '../../engine/normalize';
import type {
  AlertEvent,
  CloudSnapshot,
  Role,
  RoomData,
  RoomDocument
} from '../../types/dadbucks';
import { PHOTO_PROOF_RETENTION_MS } from '../../utils/imageCompress';
import type { CreateRoomInput } from '../dataAdapter';

export const MAX_SNAPSHOTS = 10;
export const MAX_ALERTS = 50;

export function summarizeUpdates(updates: Record<string, unknown>): string {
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

export function isPermissionDeniedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  return /permission[_ -]?denied/i.test(msg) || /permission[_ -]?denied/i.test(code);
}

export function buildPrunedAlertUpdates(
  alert: Omit<AlertEvent, 'id' | 'createdAt'>,
  role: Role,
  uid: string | null,
  cachedAlerts: Record<string, AlertEvent>
): { updates: Record<string, unknown>; nextCachedAlerts: Record<string, AlertEvent> } {
  const id = generateId('alert');
  const newAlert = stripUndefined({
    ...alert,
    id,
    createdAt: Date.now(),
    fromUid: uid ?? undefined
  }) as AlertEvent;
  const updates: Record<string, unknown> = {
    [`alerts/${id}`]: newAlert
  };
  let nextCachedAlerts = cachedAlerts;
  if (role === 'parent') {
    nextCachedAlerts = {
      ...cachedAlerts,
      [id]: newAlert
    };
    const sorted = Object.values(nextCachedAlerts).sort((a, b) => b.createdAt - a.createdAt);
    for (const stale of sorted.slice(MAX_ALERTS)) {
      updates[`alerts/${stale.id}`] = null;
      delete nextCachedAlerts[stale.id];
    }
  }
  return { updates, nextCachedAlerts };
}

export function buildInitialRoomDocument(
  input: CreateRoomInput,
  uid: string,
  email: string | null,
  nowMs = Date.now()
): { doc: RoomDocument; ownerLabel: string } {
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

  return { doc, ownerLabel };
}

export async function uploadProofPhotoToStorage(
  app: FirebaseApp,
  roomId: string,
  choreId: string,
  kidId: string,
  blob: Blob
): Promise<PhotoProofPayload> {
  const storageMod = await import('firebase/storage');
  const storage = storageMod.getStorage(app);
  const nowMs = Date.now();
  const expiresAt = nowMs + PHOTO_PROOF_RETENTION_MS;
  const safeChore = choreId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'chore';
  const safeKid = kidId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'kid';
  const path = `rooms/${roomId}/proofs/${safeKid}_${safeChore}_${nowMs}.jpg`;
  const storageRef = storageMod.ref(storage, path);
  const snap = await storageMod.uploadBytes(storageRef, blob, {
    contentType: 'image/jpeg',
    customMetadata: {
      roomId,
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

export function buildCloudSnapshotUpdates(
  data: RoomData,
  cachedSnapshots: Record<string, CloudSnapshot>,
  label: string,
  trigger: CloudSnapshot['trigger'] = 'manual'
): { snap: CloudSnapshot; updates: Record<string, unknown> } {
  const id = generateId('snap');
  const snap: CloudSnapshot = {
    id,
    createdAt: Date.now(),
    label: label.trim() || 'Snapshot',
    trigger,
    summary: `${data.kidOrder.length} kids · ${Object.keys(data.chores).length} chores · ${Object.keys(data.rewards).length} rewards`,
    data: structuredClone(data)
  };
  const nextSnaps = { ...cachedSnapshots, [id]: snap };
  const sorted = Object.values(nextSnaps).sort((a, b) => b.createdAt - a.createdAt);
  const updates: Record<string, unknown> = { [`snapshots/${id}`]: snap };
  for (const stale of sorted.slice(MAX_SNAPSHOTS)) {
    updates[`snapshots/${stale.id}`] = null;
  }
  return { snap, updates };
}

export function serializeRoomBackupJson(data: RoomData): string {
  return JSON.stringify(
    {
      app: 'dadbucks',
      version: 1,
      exportedAt: new Date().toISOString(),
      data
    },
    null,
    2
  );
}

export function parseRoomBackupJson(jsonText: string): RoomData {
  const parsed = JSON.parse(jsonText) as { data?: RoomData } & Partial<RoomData>;
  const rawData = parsed.data ?? parsed;
  if (!rawData || typeof rawData !== 'object' || !rawData.kids) {
    throw new Error('Invalid Dadbucks backup JSON.');
  }
  return normalizeRoomData(rawData);
}
