import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateRoomInput } from '../dataAdapter';

const {
  mockAuthState,
  mockGet,
  mockSet,
  mockUpdate,
  mockOnValue,
  mockRef,
  mockHttpsCallableImpl
} = vi.hoisted(() => ({
  mockAuthState: {
    currentUser: {
      uid: 'owner-uid-1',
      email: 'dad@example.com',
      isAnonymous: false
    } as { uid: string; email: string | null; isAnonymous: boolean } | null
  },
  mockGet: vi.fn(),
  mockSet: vi.fn(),
  mockUpdate: vi.fn(),
  mockOnValue: vi.fn(),
  mockRef: vi.fn((_db: unknown, path: string) => ({ path })),
  mockHttpsCallableImpl: vi.fn()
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
  signInAnonymously: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn()
}));

vi.mock('firebase/database', () => ({
  get: mockGet,
  getDatabase: vi.fn(() => ({ name: 'test-db' })),
  onValue: mockOnValue,
  ref: mockRef,
  remove: vi.fn(async () => {}),
  set: mockSet,
  update: mockUpdate
}));

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(() => ({ region: 'us-central1' })),
  httpsCallable: vi.fn((_fns: unknown, name: string) => (payload: unknown) =>
    mockHttpsCallableImpl(name, payload)
  )
}));

vi.mock('../offlineStore', () => ({
  cacheRoomData: vi.fn(async () => {}),
  enqueueMutation: vi.fn(async () => {}),
  listQueuedMutations: vi.fn(async () => []),
  loadCachedRoomData: vi.fn(async () => null),
  removeQueuedMutation: vi.fn(async () => {}),
  updateQueuedMutation: vi.fn(async () => {})
}));

import { FirebaseRoomAdapter } from '../firebaseAdapter';

const createInput: CreateRoomInput = {
  roomId: 'BLAZE1',
  familyName: 'Lanier Family',
  roomIcon: '💵',
  accentColor: '#10b981',
  timeZone: 'America/Chicago',
  kids: [{ name: 'Maya', avatar: '🦊', color: '#10b981' }],
  includeStarterPack: false
};

function seedSubscribedRoom(adapter: FirebaseRoomAdapter) {
  mockOnValue.mockImplementation((targetRef: { path: string }, cb: (snap: unknown) => void) => {
    if (targetRef.path.endsWith('/data')) {
      cb({
        exists: () => true,
        val: () => ({
          settings: { familyName: 'Lanier Family', timeZone: 'America/Chicago' },
          kidOrder: ['maya'],
          kids: {
            maya: {
              id: 'maya',
              name: 'Maya',
              avatar: '🦊',
              color: '#10b981',
              streakCurrent: 1,
              streakBest: 1,
              badges: {}
            }
          },
          chores: {
            c1: {
              id: 'c1',
              title: 'Empty Dishwasher',
              icon: '🍽️',
              valueDb: 4,
              assignmentType: 'specific',
              assignedKidIds: ['maya'],
              scheduleType: 'daily',
              deadlineMode: 'none',
              autoApprove: false,
              archived: false,
              createdAt: 100
            }
          },
          choreClaims: {
            claim_1: {
              id: 'claim_1',
              choreId: 'c1',
              periodKey: '2026-12-28',
              kidId: 'maya',
              status: 'pending_approval',
              submittedAt: 1000
            }
          },
          rewards: {
            rew_1: {
              id: 'rew_1',
              title: 'Movie Night',
              icon: '🍿',
              category: 'outings',
              costDb: 10,
              featured: true,
              isCashOut: false,
              cooldownDays: 0,
              active: true,
              createdAt: 100
            }
          },
          redemptions: {
            red_1: {
              id: 'red_1',
              rewardId: 'rew_1',
              rewardTitle: 'Movie Night',
              rewardIcon: '🍿',
              category: 'outings',
              kidId: 'maya',
              costDb: 10,
              status: 'pending',
              createdAt: 1000
            }
          },
          requests: {},
          ledger: {
            l1: {
              id: 'l1',
              kidId: 'maya',
              type: 'chore_earned',
              amountDb: 20,
              note: 'Seed',
              createdAt: 500,
              createdBy: 'parent'
            }
          }
        })
      });
    }
    return () => {};
  });
  return adapter.subscribeRoom('BLAZE1', () => {}, () => {});
}

describe('BlazeCallableClient & FirebaseRoomAdapter routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSet.mockResolvedValue(undefined);
    mockUpdate.mockResolvedValue(undefined);
  });

  it('routes resolveChoreClaim through atomicResolveChoreClaim without duplicate client RTDB writes', async () => {
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    mockHttpsCallableImpl.mockResolvedValueOnce({
      data: { ok: true, status: 'approved', awardedDb: 4, newBadges: ['first_chore'] }
    });

    const adapter = new FirebaseRoomAdapter({ enableBlazeCallables: true });
    await adapter.createRoom(createInput);
    const unsub = seedSubscribedRoom(adapter);
    await vi.waitFor(() => expect(mockOnValue).toHaveBeenCalled());

    const res = await adapter.resolveChoreClaim('claim_1', 'approve', { awardedDb: 4 });
    expect(res).toEqual({ newBadges: ['first_chore'] });
    expect(mockHttpsCallableImpl).toHaveBeenCalledWith(
      'atomicResolveChoreClaim',
      expect.objectContaining({
        roomId: 'BLAZE1',
        claimId: 'claim_1',
        action: 'approve',
        awardedDb: 4
      })
    );
    expect(mockUpdate).not.toHaveBeenCalled();
    unsub();
  });

  it('surfaces failed-precondition conflicts from Blaze callables without falling back to double-writes', async () => {
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    const conflictErr = Object.assign(
      new Error('Claim was already resolved by another parent.'),
      { code: 'functions/failed-precondition' }
    );
    mockHttpsCallableImpl.mockRejectedValueOnce(conflictErr);

    const adapter = new FirebaseRoomAdapter({ enableBlazeCallables: true });
    await adapter.createRoom(createInput);
    const unsub = seedSubscribedRoom(adapter);
    await vi.waitFor(() => expect(mockOnValue).toHaveBeenCalled());

    await expect(
      adapter.resolveChoreClaim('claim_1', 'approve', { awardedDb: 4 })
    ).rejects.toThrow(/already resolved by another parent/i);
    expect(mockUpdate).not.toHaveBeenCalled();
    unsub();
  });

  it('falls back to RTDB multi-path updates and memoizes unavailability when Blaze Functions are undeployed (Spark tier)', async () => {
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    const notFoundErr = Object.assign(new Error('Function not found'), {
      code: 'functions/not-found'
    });
    mockHttpsCallableImpl.mockRejectedValueOnce(notFoundErr);

    const adapter = new FirebaseRoomAdapter({ enableBlazeCallables: true });
    await adapter.createRoom(createInput);
    const unsub = seedSubscribedRoom(adapter);
    await vi.waitFor(() => expect(mockOnValue).toHaveBeenCalled());

    await adapter.resolveChoreClaim('claim_1', 'approve', { awardedDb: 4 });
    expect(mockHttpsCallableImpl).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledTimes(1);

    // Subsequent parent action in the same session skips callable probe immediately
    await adapter.resolveRedemption('red_1', 'fulfill');
    expect(mockHttpsCallableImpl).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledTimes(2);
    unsub();
  });
});
