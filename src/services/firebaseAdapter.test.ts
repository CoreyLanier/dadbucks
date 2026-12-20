import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateRoomInput } from './dataAdapter';

const {
  mockAuthState,
  mockGet,
  mockSet,
  mockOnValue,
  mockRef,
  mockCacheRoomData,
  mockSignInAnonymously
} = vi.hoisted(() => ({
  mockAuthState: {
    currentUser: null as { uid: string; email: string | null; isAnonymous: boolean } | null
  },
  mockGet: vi.fn(),
  mockSet: vi.fn(),
  mockOnValue: vi.fn(),
  mockRef: vi.fn((_db: unknown, path: string) => ({ path })),
  mockCacheRoomData: vi.fn(async () => {}),
  mockSignInAnonymously: vi.fn()
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: 'test-app' }))
}));

vi.mock('firebase/app-check', () => ({
  initializeAppCheck: vi.fn(() => ({})),
  ReCaptchaEnterpriseProvider: vi.fn()
}));

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  getAuth: vi.fn(() => ({
    authStateReady: vi.fn(async () => {}),
    get currentUser() {
      return mockAuthState.currentUser;
    }
  })),
  onAuthStateChanged: vi.fn(() => () => {}),
  signInAnonymously: mockSignInAnonymously,
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn()
}));

vi.mock('firebase/database', () => ({
  get: mockGet,
  getDatabase: vi.fn(() => ({ name: 'test-db' })),
  onValue: mockOnValue,
  ref: mockRef,
  remove: vi.fn(),
  set: mockSet,
  update: vi.fn()
}));

vi.mock('./offlineStore', () => ({
  cacheRoomData: mockCacheRoomData,
  enqueueMutation: vi.fn(async () => {}),
  listQueuedMutations: vi.fn(async () => []),
  loadCachedRoomData: vi.fn(async () => null),
  removeQueuedMutation: vi.fn(async () => {})
}));

import { FirebaseRoomAdapter } from './firebaseAdapter';

const sampleCreateInput: CreateRoomInput = {
  roomId: 'TESTO',
  familyName: 'My Family',
  roomIcon: '💵',
  accentColor: '#10b981',
  timeZone: 'America/Chicago',
  adultPassword: '',
  kids: [{ name: 'kid0', avatar: '🦊', color: '#10b981', password: '' }],
  includeStarterPack: true
};

describe('FirebaseRoomAdapter permission handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.currentUser = {
      uid: 'parent-uid-1',
      email: 'parent@example.com',
      isAnonymous: false
    };
    mockSet.mockResolvedValue(undefined);
    mockOnValue.mockReturnValue(() => {});
  });

  it('creates a room when reading updatedAt fails with Permission denied', async () => {
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    const adapter = new FirebaseRoomAdapter();

    const session = await adapter.createRoom(sampleCreateInput);

    expect(session).toEqual({
      mode: 'firebase',
      roomId: 'TESTO',
      role: 'parent',
      ownerEmail: 'parent@example.com'
    });
    expect(mockGet).toHaveBeenCalledWith({ path: 'rooms/TESTO/updatedAt' });
    expect(mockSet).toHaveBeenCalledTimes(1);
    const [targetRef, payload] = mockSet.mock.calls[0];
    expect(targetRef).toEqual({ path: 'rooms/TESTO' });
    expect(payload.ownerUid).toBe('parent-uid-1');
    expect(payload.parentUids).toEqual({ 'parent-uid-1': true });
    expect(mockCacheRoomData).toHaveBeenCalledWith('TESTO', expect.any(Object));
  });

  it('throws already exists and skips set when updatedAt exists', async () => {
    mockGet.mockResolvedValueOnce({ exists: () => true });
    const adapter = new FirebaseRoomAdapter();

    await expect(adapter.createRoom(sampleCreateInput)).rejects.toThrow(/already exists/i);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('wraps Permission denied from set with a helpful message', async () => {
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    mockSet.mockRejectedValueOnce(new Error('Permission denied'));
    const adapter = new FirebaseRoomAdapter();

    await expect(adapter.createRoom(sampleCreateInput)).rejects.toThrow(
      /Permission denied creating room "TESTO".*database\.rules\.json/i
    );
  });

  it('translates Permission denied on openRoomAsParent into a friendly message', async () => {
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    const adapter = new FirebaseRoomAdapter();

    await expect(adapter.openRoomAsParent('TESTO')).rejects.toThrow(
      'Room "TESTO" was not found or your account does not have parent access to it.'
    );
  });

  it('does not overwrite an existing pendingDevices entry during kid device pairing', async () => {
    mockAuthState.currentUser = {
      uid: 'kid-uid-1',
      email: null,
      isAnonymous: true
    };
    mockGet
      .mockResolvedValueOnce({ exists: () => false }) // kidUids/kid-uid-1
      .mockResolvedValueOnce({ exists: () => true }); // pendingDevices/kid-uid-1

    const adapter = new FirebaseRoomAdapter();
    const unsub = await adapter.requestKidDeviceAccess(
      'TESTO',
      'iPad',
      () => {},
      () => {}
    );

    expect(mockGet).toHaveBeenCalledWith({ path: 'rooms/TESTO/kidUids/kid-uid-1' });
    expect(mockGet).toHaveBeenCalledWith({ path: 'rooms/TESTO/pendingDevices/kid-uid-1' });
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockOnValue).toHaveBeenCalledTimes(1);
    unsub();
  });
});
