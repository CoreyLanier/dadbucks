import { describe, expect, it } from 'vitest';
import {
  evaluatePinThrottle,
  findKidRoomForGoogleUser,
  hashKidPinServer,
  matchKidsByPin,
  PIN_THROTTLE_MAX_FAILS,
  PIN_THROTTLE_WINDOW_MS
} from '../../functions/src/kidAuthLogic';
import { hashKidPin } from '../utils/pin';

describe('Kid persistent login logic (Google + 4-digit PIN)', () => {
  it('computes identical SHA-256 kid PIN hashes on client and server', async () => {
    const clientHash = await hashKidPin('4829', 'LANIER2026', 'kid_son');
    const serverHash = hashKidPinServer('4829', 'lanier2026', 'kid_son');
    expect(clientHash).toBe(serverHash);
    expect(serverHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('matches kids by 4-digit PIN and handles duplicate PIN ambiguity cleanly', () => {
    const roomId = 'FAM2026';
    const kids = {
      son: { name: 'Leo', avatar: '🦖' },
      daughter: { name: 'Maya', avatar: '🦊' }
    };
    const kidAccess = {
      son: { pinHash: hashKidPinServer('1234', roomId, 'son') },
      daughter: { pinHash: hashKidPinServer('1234', roomId, 'daughter') }
    };

    const wrong = matchKidsByPin(roomId, '9999', kidAccess, kids);
    expect(wrong).toHaveLength(0);

    const both = matchKidsByPin(roomId, '1234', kidAccess, kids);
    expect(both).toHaveLength(2);

    const disambiguated = matchKidsByPin(roomId, '1234', kidAccess, kids, 'son');
    expect(disambiguated).toEqual([{ kidId: 'son', name: 'Leo', avatar: '🦖' }]);
  });

  it('throttles excessive failed PIN attempts and resets after the window expires', () => {
    const start = 1_700_000_000_000;
    const ok = evaluatePinThrottle(null, start);
    expect(ok.allowed).toBe(true);
    expect(ok.nextStateOnFailure).toEqual({ windowStartMs: start, failedCount: 1 });

    const blocked = evaluatePinThrottle(
      { windowStartMs: start, failedCount: PIN_THROTTLE_MAX_FAILS },
      start + 60_000
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    const reset = evaluatePinThrottle(
      { windowStartMs: start, failedCount: PIN_THROTTLE_MAX_FAILS },
      start + PIN_THROTTLE_WINDOW_MS + 1000
    );
    expect(reset.allowed).toBe(true);
    expect(reset.nextStateOnFailure.failedCount).toBe(1);
  });

  it('resolves Google-signed-in kids via existing kidUids or verified pre-linked email', () => {
    const rooms = {
      FAM2026: {
        kidUids: {
          uid_already: { kidId: 'daughter' }
        },
        kidAccess: {
          daughter: { googleEmail: 'Maya@Gmail.com' }
        },
        data: {
          kids: {
            daughter: { name: 'Maya' }
          }
        }
      }
    };

    // Existing UID takes precedence
    expect(findKidRoomForGoogleUser('uid_already', undefined, false, rooms)).toEqual({
      roomId: 'FAM2026',
      kidId: 'daughter',
      source: 'existing_uid'
    });

    // Unverified email must NOT auto-link
    expect(findKidRoomForGoogleUser('uid_new', 'maya@gmail.com', false, rooms)).toBeNull();

    // Verified pre-linked email auto-links cleanly (case-insensitive)
    expect(findKidRoomForGoogleUser('uid_new', 'maya@gmail.com', true, rooms)).toEqual({
      roomId: 'FAM2026',
      kidId: 'daughter',
      source: 'prelinked_email'
    });
  });
});
