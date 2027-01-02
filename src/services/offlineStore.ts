import type { RoomData, SessionState } from '../types/dadbucks';

const DB_NAME = 'dadbucks-offline-v1';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_QUEUE = 'queue';

export interface QueuedMutation {
  id: string;
  roomId: string;
  updates: Record<string, unknown>;
  createdAt: number;
  summary?: string;
  lastError?: string;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) db.createObjectStore(STORE_KV);
        if (!db.objectStoreNames.contains(STORE_QUEUE)) db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function cacheRoomData(roomId: string, data: RoomData): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(data, `room:${roomId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadCachedRoomData(roomId: string): Promise<RoomData | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(`room:${roomId}`);
      req.onsuccess = () => resolve((req.result as RoomData) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function enqueueMutation(item: QueuedMutation): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listQueuedMutations(roomId?: string): Promise<QueuedMutation[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => {
        const all = (req.result as QueuedMutation[]) ?? [];
        resolve(roomId ? all.filter((m) => m.roomId === roomId) : all);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function removeQueuedMutation(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function updateQueuedMutation(
  id: string,
  patch: Partial<Pick<QueuedMutation, 'lastError' | 'summary'>>
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as QueuedMutation | undefined;
        if (existing) {
          store.put({ ...existing, ...patch });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const SESSION_KEY = 'dadbucks_session_v1';
const LAST_ROOM_KEY = 'dadbucks_last_room_v1';

export function saveLastRoomId(roomId: string): void {
  const clean = roomId.trim().toUpperCase();
  if (!clean) return;
  try {
    localStorage.setItem(LAST_ROOM_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

export function loadLastRoomId(): string {
  try {
    return localStorage.getItem(LAST_ROOM_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveSession(session: SessionState | null): void {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      if (session.mode === 'firebase' && session.roomId) {
        saveLastRoomId(session.roomId);
      }
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadSession(): SessionState | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionState;
    if (!parsed.roomId || !parsed.role || !parsed.mode) return null;
    return parsed;
  } catch {
    return null;
  }
}

const ALERTS_READ_PREFIX = 'dadbucks_alerts_read_v1';

export function getAlertReadKey(session: Pick<SessionState, 'mode' | 'roomId' | 'role' | 'kidId'>): string {
  const scope = session.role === 'kid' ? `kid:${session.kidId ?? 'default'}` : 'parent';
  return `${ALERTS_READ_PREFIX}:${session.mode}:${session.roomId}:${scope}`;
}

export function saveLastReadAlertsAt(
  session: Pick<SessionState, 'mode' | 'roomId' | 'role' | 'kidId'>,
  timestampMs: number
): void {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return;
  try {
    localStorage.setItem(getAlertReadKey(session), String(Math.floor(timestampMs)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Loads the persisted last-read alert timestamp for this room + role/kid.
 * On first load for a scope, initializes and persists `nowMs` so old room
 * history does not flood as unread, while any subsequent alerts survive reloads.
 */
export function loadLastReadAlertsAt(
  session: Pick<SessionState, 'mode' | 'roomId' | 'role' | 'kidId'>,
  nowMs = Date.now()
): number {
  const key = getAlertReadKey(session);
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
    const initial = Math.floor(nowMs);
    localStorage.setItem(key, String(initial));
    return initial;
  } catch {
    return Math.floor(nowMs);
  }
}
