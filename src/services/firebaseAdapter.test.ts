import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateRoomInput } from './dataAdapter';

const {
  mockAuthState,
  mockGet,
  mockSet,
  mockUpdate,
  mockRemove,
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
  mockUpdate: vi.fn(),
  mockRemove: vi.fn(),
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
  remove: mockRemove,
  set: mockSet,
  update: mockUpdate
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
  kids: [{ name: 'kid0', avatar: '🦊', color: '#10b981' }],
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
    mockUpdate.mockResolvedValue(undefined);
    mockRemove.mockResolvedValue(undefined);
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
    expect(payload.parentProfiles['parent-uid-1']).toMatchObject({
      email: 'parent@example.com',
      label: 'parent'
    });
    expect(payload.auth).toBeUndefined();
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

describe('FirebaseRoomAdapter co-parent access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.currentUser = {
      uid: 'coparent-uid-2',
      email: 'mom@example.com',
      isAnonymous: false
    };
    mockSet.mockResolvedValue(undefined);
    mockUpdate.mockResolvedValue(undefined);
    mockRemove.mockResolvedValue(undefined);
    mockOnValue.mockReturnValue(() => {});
  });

  it('rejects anonymous users requesting co-parent access', async () => {
    mockAuthState.currentUser = {
      uid: 'anon-uid',
      email: null,
      isAnonymous: true
    };
    const adapter = new FirebaseRoomAdapter();

    await expect(
      adapter.requestCoParentAccess('TESTO', 'Mom', () => {}, () => {})
    ).rejects.toThrow(/sign in with Google or email/i);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('submits a pendingParents request and opens the room once parentUids/$uid turns true', async () => {
    mockGet
      .mockResolvedValueOnce({ exists: () => false, val: () => null }) // parentUids/coparent-uid-2
      .mockResolvedValueOnce({ exists: () => false }) // pendingParents/coparent-uid-2
      .mockResolvedValueOnce({
        exists: () => true,
        val: () => ({ settings: { familyName: 'Lanier Family' }, kidOrder: [], kids: {} })
      }); // openRoomAsParent -> data

    let capturedOnValueCb: ((snap: { exists: () => boolean; val: () => unknown }) => void) | null =
      null;
    const mockUnsub = vi.fn();
    mockOnValue.mockImplementationOnce((_ref, cb) => {
      capturedOnValueCb = cb;
      return mockUnsub;
    });

    const onApproved = vi.fn();
    const onError = vi.fn();
    const adapter = new FirebaseRoomAdapter();

    const unsub = await adapter.requestCoParentAccess('TESTO', 'Mom', onApproved, onError);

    expect(mockSet).toHaveBeenCalledWith(
      { path: 'rooms/TESTO/pendingParents/coparent-uid-2' },
      expect.objectContaining({
        email: 'mom@example.com',
        label: 'Mom',
        createdAt: expect.any(Number)
      })
    );
    expect(mockOnValue).toHaveBeenCalledWith(
      { path: 'rooms/TESTO/parentUids/coparent-uid-2' },
      expect.any(Function),
      expect.any(Function)
    );

    // Simulate owner approving the co-parent
    capturedOnValueCb!({ exists: () => true, val: () => true });
    await vi.waitFor(() => {
      expect(onApproved).toHaveBeenCalledWith({
        mode: 'firebase',
        roomId: 'TESTO',
        role: 'parent',
        ownerEmail: 'mom@example.com'
      });
    });
    expect(mockUnsub).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    unsub();
  });

  it('opens immediately without creating pendingParents when already an approved co-parent', async () => {
    mockGet
      .mockResolvedValueOnce({ exists: () => true, val: () => true }) // parentUids/coparent-uid-2
      .mockResolvedValueOnce({
        exists: () => true,
        val: () => ({ settings: { familyName: 'Lanier Family' }, kidOrder: [], kids: {} })
      }); // openRoomAsParent -> data

    const onApproved = vi.fn();
    const adapter = new FirebaseRoomAdapter();
    const unsub = await adapter.requestCoParentAccess('TESTO', 'Mom', onApproved, () => {});

    expect(mockSet).not.toHaveBeenCalled();
    expect(mockOnValue).not.toHaveBeenCalled();
    expect(onApproved).toHaveBeenCalledWith({
      mode: 'firebase',
      roomId: 'TESTO',
      role: 'parent',
      ownerEmail: 'mom@example.com'
    });
    unsub();
  });

  it('does not overwrite an existing pendingParents request', async () => {
    mockGet
      .mockResolvedValueOnce({ exists: () => false, val: () => null }) // parentUids
      .mockResolvedValueOnce({ exists: () => true }); // pendingParents already exists

    const adapter = new FirebaseRoomAdapter();
    const unsub = await adapter.requestCoParentAccess('TESTO', 'Mom', () => {}, () => {});

    expect(mockSet).not.toHaveBeenCalled();
    expect(mockOnValue).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('translates Permission denied on pendingParents write into a helpful message', async () => {
    mockGet
      .mockResolvedValueOnce({ exists: () => false, val: () => null })
      .mockResolvedValueOnce({ exists: () => false });
    mockSet.mockRejectedValueOnce(new Error('Permission denied'));

    const adapter = new FirebaseRoomAdapter();
    await expect(
      adapter.requestCoParentAccess('GHOST', 'Mom', () => {}, () => {})
    ).rejects.toThrow(/Room "GHOST" was not found or cannot accept co-parent requests/i);
  });

  it('approves a pending co-parent atomically and handles owner-only Permission denied', async () => {
    mockAuthState.currentUser = {
      uid: 'owner-uid-1',
      email: 'dad@example.com',
      isAnonymous: false
    };
    mockGet.mockRejectedValueOnce(new Error('Permission denied')); // createRoom check
    const adapter = new FirebaseRoomAdapter();
    await adapter.createRoom(sampleCreateInput);

    await adapter.approvePendingParent('coparent-uid-2', 'Mom', 'mom@example.com');
    expect(mockUpdate).toHaveBeenCalledWith(
      { path: 'rooms/TESTO' },
      expect.objectContaining({
        'parentUids/coparent-uid-2': true,
        'parentProfiles/coparent-uid-2': expect.objectContaining({
          email: 'mom@example.com',
          label: 'Mom',
          approvedAt: expect.any(Number)
        }),
        'pendingParents/coparent-uid-2': null
      })
    );

    mockUpdate.mockRejectedValueOnce(new Error('PERMISSION_DENIED'));
    await expect(
      adapter.approvePendingParent('coparent-uid-3', 'Other', 'other@example.com')
    ).rejects.toThrow('Only the room owner can approve co-parent access.');
  });

  it('rejects a pending co-parent and handles Permission denied', async () => {
    mockAuthState.currentUser = {
      uid: 'owner-uid-1',
      email: 'dad@example.com',
      isAnonymous: false
    };
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    const adapter = new FirebaseRoomAdapter();
    await adapter.createRoom(sampleCreateInput);

    await adapter.rejectPendingParent('coparent-uid-2');
    expect(mockRemove).toHaveBeenCalledWith({
      path: 'rooms/TESTO/pendingParents/coparent-uid-2'
    });

    mockRemove.mockRejectedValueOnce(new Error('Permission denied'));
    await expect(adapter.rejectPendingParent('coparent-uid-2')).rejects.toThrow(
      'Only the room owner can dismiss co-parent requests.'
    );
  });

  it('revokes a co-parent, prevents revoking the owner, and translates Permission denied', async () => {
    mockAuthState.currentUser = {
      uid: 'owner-uid-1',
      email: 'dad@example.com',
      isAnonymous: false
    };
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    const adapter = new FirebaseRoomAdapter();
    await adapter.createRoom(sampleCreateInput);

    await expect(adapter.revokeCoParent('owner-uid-1')).rejects.toThrow(
      'The room owner cannot be revoked.'
    );
    expect(mockUpdate).not.toHaveBeenCalled();

    await adapter.revokeCoParent('coparent-uid-2');
    expect(mockUpdate).toHaveBeenCalledWith(
      { path: 'rooms/TESTO' },
      {
        'parentUids/coparent-uid-2': null,
        'parentProfiles/coparent-uid-2': null
      }
    );

    mockUpdate.mockRejectedValueOnce(new Error('Permission denied'));
    await expect(adapter.revokeCoParent('coparent-uid-3')).rejects.toThrow(
      'Only the room owner can revoke co-parent access.'
    );
  });

  it('subscribeParents only watches pendingParents for the room owner', async () => {
    mockAuthState.currentUser = {
      uid: 'coparent-uid-2',
      email: 'mom@example.com',
      isAnonymous: false
    };
    mockGet.mockResolvedValueOnce({
      exists: () => true,
      val: () => ({ settings: { familyName: 'Lanier Family' }, kidOrder: [], kids: {} })
    });

    const adapter = new FirebaseRoomAdapter();
    await adapter.openRoomAsParent('TESTO');

    const watchedPaths: string[] = [];
    mockOnValue.mockImplementation((targetRef: { path: string }, cb: (snap: unknown) => void) => {
      watchedPaths.push(targetRef.path);
      if (targetRef.path.endsWith('/ownerUid')) {
        cb({ exists: () => true, val: () => 'owner-uid-1' });
      } else if (targetRef.path.endsWith('/parentUids')) {
        cb({ val: () => ({ 'owner-uid-1': true, 'coparent-uid-2': true }) });
      } else if (targetRef.path.endsWith('/parentProfiles')) {
        cb({
          val: () => ({
            'owner-uid-1': { email: 'dad@example.com', label: 'Dad', approvedAt: 100 },
            'coparent-uid-2': { email: 'mom@example.com', label: 'Mom', approvedAt: 200 }
          })
        });
      }
      return () => {};
    });

    const onUpdate = vi.fn();
    const unsub = adapter.subscribeParents(onUpdate);
    await vi.waitFor(() => {
      expect(onUpdate).toHaveBeenCalled();
    });

    expect(watchedPaths).not.toContain('rooms/TESTO/pendingParents');
    const latest = onUpdate.mock.calls[onUpdate.mock.calls.length - 1][0];
    expect(latest.isOwner).toBe(false);
    expect(latest.pending).toEqual([]);
    expect(latest.approved.map((p: { uid: string }) => p.uid)).toEqual([
      'owner-uid-1',
      'coparent-uid-2'
    ]);
    unsub();
  });
});

describe('FirebaseRoomAdapter Phase 0 fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSet.mockResolvedValue(undefined);
    mockUpdate.mockResolvedValue(undefined);
    mockRemove.mockResolvedValue(undefined);
    mockOnValue.mockReturnValue(() => {});
  });

  it('auto-approves 0 DB habits with streak and badge updates without writing a ledger row', async () => {
    mockAuthState.currentUser = {
      uid: 'kid-uid-1',
      email: null,
      isAnonymous: true
    };
    const adapter = new FirebaseRoomAdapter();
    let alertsCb: ((snap: { val: () => unknown }) => void) | null = null;
    mockOnValue.mockImplementation((targetRef: { path: string }, cb: (snap: unknown) => void) => {
      if (targetRef.path.endsWith('/data')) {
        cb({
          exists: () => true,
          val: () => ({
            settings: { familyName: 'Test Family', timeZone: 'America/Chicago' },
            kidOrder: ['maya'],
            kids: {
              maya: {
                id: 'maya',
                name: 'Maya',
                avatar: '🦊',
                color: '#10b981',
                streakCurrent: 0,
                streakBest: 0,
                badges: {}
              }
            },
            chores: {
              h1: {
                id: 'h1',
                title: 'Brush Teeth',
                icon: '🪥',
                valueDb: 0,
                assignmentType: 'everyone',
                assignedKidIds: [],
                scheduleType: 'daily',
                deadlineMode: 'none',
                autoApprove: true,
                archived: false,
                createdAt: 100
              }
            },
            choreClaims: {},
            rewards: {},
            redemptions: {},
            requests: {},
            ledger: {}
          })
        });
      } else if (targetRef.path.endsWith('/alerts')) {
        alertsCb = cb;
      }
      return () => {};
    });

    const unsub = adapter.subscribeRoom('TESTO', () => {}, () => {});
    await vi.waitFor(() => expect(mockOnValue).toHaveBeenCalled());

    const res = await adapter.submitChore('h1', 'maya');
    expect(res.autoApproved).toBe(true);
    expect(res.awardedDb).toBe(0);
    expect(res.newBadges).toContain('first_chore');

    const [, payload] = mockUpdate.mock.calls[0];
    expect(payload['data/kids/maya/streakCurrent']).toBe(1);
    expect(payload['data/kids/maya/streakBest']).toBe(1);
    expect(payload['data/kids/maya/lastChoreDate']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(payload['data/kids/maya/badges/first_chore']).toEqual(expect.any(Number));
    const ledgerKeys = Object.keys(payload).filter((k) => k.startsWith('data/ledger/'));
    expect(ledgerKeys).toEqual([]);
    // Kid role must NOT emit alert deletion keys
    const deletedAlerts = Object.entries(payload).filter(
      ([k, v]) => k.startsWith('alerts/') && v === null
    );
    expect(deletedAlerts).toEqual([]);
    void alertsCb;
    unsub();
  });

  it('prunes alerts past MAX_ALERTS (50) on parent writes', async () => {
    mockAuthState.currentUser = {
      uid: 'owner-uid-1',
      email: 'dad@example.com',
      isAnonymous: false
    };
    const adapter = new FirebaseRoomAdapter();
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    await adapter.createRoom(sampleCreateInput);

    const manyAlerts: Record<string, unknown> = {};
    for (let i = 1; i <= 52; i++) {
      manyAlerts[`old_${i}`] = {
        id: `old_${i}`,
        type: 'banner',
        targetRole: 'all',
        title: `Alert ${i}`,
        body: 'Body',
        createdAt: i * 1000
      };
    }

    mockOnValue.mockImplementation((targetRef: { path: string }, cb: (snap: unknown) => void) => {
      if (targetRef.path.endsWith('/data')) {
        cb({
          exists: () => true,
          val: () => ({
            settings: { familyName: 'Test', timeZone: 'America/Chicago' },
            kidOrder: ['maya'],
            kids: {
              maya: { id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 0, streakBest: 0, badges: {} }
            },
            chores: {},
            choreClaims: {},
            rewards: {},
            redemptions: {},
            requests: {},
            ledger: {}
          })
        });
      } else if (targetRef.path.endsWith('/alerts')) {
        cb({ val: () => manyAlerts });
      }
      return () => {};
    });

    const unsub = adapter.subscribeRoom('TESTO', () => {}, () => {});
    await vi.waitFor(() => expect(mockOnValue).toHaveBeenCalled());

    await adapter.addManualLedgerEntry({
      kidId: 'maya',
      type: 'bonus',
      amountDb: 2,
      note: 'Great attitude'
    });

    const [, payload] = mockUpdate.mock.calls[0];
    expect(payload['alerts/old_1']).toBeNull();
    expect(payload['alerts/old_2']).toBeNull();
    expect(payload['alerts/old_3']).toBeNull();
    expect(payload['alerts/old_4']).toBeUndefined();
    unsub();
  });

  it('rejects approving a pending sibling transfer when balance is insufficient or already resolved', async () => {
    mockAuthState.currentUser = {
      uid: 'owner-uid-1',
      email: 'dad@example.com',
      isAnonymous: false
    };
    const adapter = new FirebaseRoomAdapter();
    mockGet.mockRejectedValueOnce(new Error('Permission denied'));
    await adapter.createRoom(sampleCreateInput);

    mockOnValue.mockImplementation((targetRef: { path: string }, cb: (snap: unknown) => void) => {
      if (targetRef.path.endsWith('/data')) {
        cb({
          exists: () => true,
          val: () => ({
            settings: { familyName: 'Test', timeZone: 'America/Chicago', allowNegativeBalance: false },
            kidOrder: ['maya', 'leo'],
            kids: {
              maya: { id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 0, streakBest: 0, badges: {} },
              leo: { id: 'leo', name: 'Leo', avatar: '🦖', color: '#38bdf8', streakCurrent: 0, streakBest: 0, badges: {} }
            },
            chores: {},
            choreClaims: {},
            rewards: {},
            redemptions: {},
            requests: {
              req_1: {
                id: 'req_1',
                type: 'transfer',
                fromKidId: 'maya',
                toKidId: 'leo',
                amountDb: 10,
                note: 'Share',
                status: 'pending',
                createdAt: 100
              },
              req_done: {
                id: 'req_done',
                type: 'transfer',
                fromKidId: 'maya',
                toKidId: 'leo',
                amountDb: 5,
                note: 'Old',
                status: 'approved',
                createdAt: 50
              }
            },
            ledger: {
              l1: {
                id: 'l1',
                kidId: 'maya',
                type: 'chore_earned',
                amountDb: 4,
                note: 'Small chore',
                createdAt: 100,
                createdBy: 'parent'
              }
            }
          })
        });
      }
      return () => {};
    });

    const unsub = adapter.subscribeRoom('TESTO', () => {}, () => {});
    await vi.waitFor(() => expect(mockOnValue).toHaveBeenCalled());

    await expect(adapter.resolveKidRequest('req_1', 'approve')).rejects.toThrow(
      /no longer has enough available Dadbucks/i
    );
    await expect(adapter.resolveKidRequest('req_done', 'approve')).rejects.toThrow(
      /already been resolved/i
    );
    unsub();
  });
});
