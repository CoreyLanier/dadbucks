import { describe, expect, it } from 'vitest';
import {
  buildServerAlertUpdates,
  computeServerClaimApprovalEffects,
  computeServerKidBalance
} from '../../functions/src/atomicEffects';
import {
  buildCoalescedPush,
  isWithinQuietHours,
  selectPushTargets
} from '../../functions/src/pushLogic';
import {
  computePrunedSnapshotIds,
  findExpiredPhotoClaimIds,
  shouldCreateDailySnapshot,
  stripUndefinedDeep,
  validateAtomicClaimTransition,
  validateAtomicKidRequestTransition,
  validateAtomicRedemptionTransition
} from '../../functions/src/snapshotLogic';
import {
  computeScaledDimensions,
  formatPhotoExpiryCountdown,
  validateProofImageFile
} from '../utils/imageCompress';
import { zonedDateTimeToUtcMs } from './chores';

describe('Blaze Cloud Functions V2 pure logic (BLAZE-02, BLAZE-03, BLAZE-04)', () => {
  it('evaluates Quiet Hours accurately across midnight wrap-around and same-day windows', () => {
    const tz = 'America/Chicago';
    const at2230 = zonedDateTimeToUtcMs('2026-06-10', '22:30', tz)!;
    const at0615 = zonedDateTimeToUtcMs('2026-06-11', '06:15', tz)!;
    const at1400 = zonedDateTimeToUtcMs('2026-06-11', '14:00', tz)!;

    expect(isWithinQuietHours(at2230, tz, '21:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(at0615, tz, '21:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(at1400, tz, '21:00', '07:00')).toBe(false);

    // Same-day window (13:00 - 15:00)
    expect(isWithinQuietHours(at1400, tz, '13:00', '15:00')).toBe(true);
    expect(isWithinQuietHours(at2230, tz, '13:00', '15:00')).toBe(false);
  });

  it('filters authorized FCM recipients and coalesces 60-second alert bursts', () => {
    const tokens = {
      owner_1: { token: 'tok_owner_123456', role: 'parent' as const },
      coparent_2: { token: 'tok_coparent_123456', role: 'parent' as const },
      kid_maya_uid: { token: 'tok_maya_123456', role: 'kid' as const, kidId: 'maya' },
      revoked_uid: { token: 'tok_revoked_123456', role: 'parent' as const }
    };
    const authCtx = {
      ownerUid: 'owner_1',
      parentUids: { owner_1: true, coparent_2: true },
      kidUids: { kid_maya_uid: { kidId: 'maya' } }
    };

    const alert = {
      id: 'a1',
      type: 'chore_submitted',
      targetRole: 'parent' as const,
      kidId: 'maya',
      title: 'Maya finished Bedtime Reset',
      body: 'Waiting for approval',
      createdAt: 10_000,
      fromUid: 'kid_maya_uid'
    };

    const targets = selectPushTargets(tokens, alert, authCtx);
    expect(targets.map((t) => t.uid)).toEqual(['owner_1', 'coparent_2']);

    // Kid-targeted alert should only reach Maya's paired device
    const kidTargets = selectPushTargets(
      tokens,
      { ...alert, targetRole: 'kid', kidId: 'maya', fromUid: 'owner_1' },
      authCtx
    );
    expect(kidTargets.map((t) => t.uid)).toEqual(['kid_maya_uid']);

    // Burst coalescing within 60 seconds
    const first = buildCoalescedPush('FAM1', alert, undefined, 100_000);
    expect(first.wasCoalesced).toBe(false);
    expect(first.nextThrottle.burstCount).toBe(1);

    const second = buildCoalescedPush('FAM1', alert, first.nextThrottle, 120_000);
    expect(second.wasCoalesced).toBe(true);
    expect(second.title).toContain('2 updates');
    expect(second.tag).toBe(first.tag);

    // After 60 seconds -> resets burst count
    const later = buildCoalescedPush('FAM1', alert, second.nextThrottle, 200_000);
    expect(later.wasCoalesced).toBe(false);
    expect(later.nextThrottle.burstCount).toBe(1);
  });

  it('decides daily snapshots, prunes beyond 10, and finds 14-day expired photo proofs', () => {
    const tz = 'America/Chicago';
    const day1 = zonedDateTimeToUtcMs('2026-06-10', '03:00', tz)!;
    const day2 = zonedDateTimeToUtcMs('2026-06-11', '03:00', tz)!;

    expect(
      shouldCreateDailySnapshot(
        { updatedAt: day1, data: { settings: { timeZone: tz, enableCloudSnapshots: false } } },
        day1
      ).shouldCreate
    ).toBe(false);

    expect(
      shouldCreateDailySnapshot(
        {
          updatedAt: day1,
          data: { settings: { timeZone: tz, enableCloudSnapshots: true } },
          snapshots: { s1: { id: 's1', createdAt: day1, trigger: 'daily' } }
        },
        day1 + 60_000
      ).reason
    ).toBe('already_saved_today');

    expect(
      shouldCreateDailySnapshot(
        {
          updatedAt: day1 - 1000,
          data: { settings: { timeZone: tz, enableCloudSnapshots: true } },
          snapshots: { s1: { id: 's1', createdAt: day1, trigger: 'daily' } }
        },
        day2
      ).reason
    ).toBe('no_changes_since_last_snapshot');

    expect(
      shouldCreateDailySnapshot(
        {
          updatedAt: day2 - 1000,
          data: { settings: { timeZone: tz, enableCloudSnapshots: true } },
          snapshots: { s1: { id: 's1', createdAt: day1, trigger: 'daily' } }
        },
        day2
      ).shouldCreate
    ).toBe(true);

    const snaps: Record<string, { id: string; createdAt: number }> = {};
    for (let i = 1; i <= 12; i++) {
      snaps[`s_${i}`] = { id: `s_${i}`, createdAt: i * 1000 };
    }
    expect(computePrunedSnapshotIds(snaps, 10)).toEqual(['s_2', 's_1']);

    const expired = findExpiredPhotoClaimIds(
      {
        c_old: { photoUrl: 'https://x/1.jpg', photoStoragePath: 'rooms/R/proofs/1.jpg', photoExpiresAt: 1000 },
        c_fresh: { photoUrl: 'https://x/2.jpg', photoStoragePath: 'rooms/R/proofs/2.jpg', photoExpiresAt: 9000 },
        c_done: { photoUrl: undefined, photoExpired: true, photoExpiresAt: 500 }
      },
      5000
    );
    expect(expired).toEqual([{ claimId: 'c_old', photoStoragePath: 'rooms/R/proofs/1.jpg' }]);
  });

  it('guards atomic chore claim & redemption transitions against double-processing', () => {
    expect(validateAtomicClaimTransition({ status: 'pending_approval' }, 'approve').ok).toBe(true);
    expect(validateAtomicClaimTransition({ status: 'approved' }, 'approve').ok).toBe(false);

    expect(validateAtomicRedemptionTransition({ status: 'pending' }, 'approve')).toEqual({
      ok: true,
      shouldDebit: true
    });
    expect(validateAtomicRedemptionTransition({ status: 'approved' }, 'fulfill')).toEqual({
      ok: true,
      shouldDebit: false
    });
    expect(validateAtomicRedemptionTransition({ status: 'approved' }, 'approve').ok).toBe(false);
    expect(validateAtomicRedemptionTransition({ status: 'fulfilled' }, 'fulfill').ok).toBe(false);
    expect(validateAtomicKidRequestTransition({ status: 'pending' }).ok).toBe(true);
    expect(validateAtomicKidRequestTransition({ status: 'approved' }).ok).toBe(false);
  });

  it('computes server-side atomic claim effects (streaks, shields, badges, alerts, undefined stripping)', () => {
    const cleaned = stripUndefinedDeep({ a: 1, b: undefined, nested: { ok: true, drop: undefined } });
    expect(cleaned).toEqual({ a: 1, nested: { ok: true } });
    expect('b' in cleaned).toBe(false);

    const tz = 'America/Chicago';
    const claims: Record<
      string,
      { id: string; choreId: string; kidId: string; status: string; submittedAt: number }
    > = {};
    for (let d = 1; d <= 6; d++) {
      const ts = zonedDateTimeToUtcMs(`2026-06-0${d}`, '16:00', tz)!;
      claims[`c_${d}`] = {
        id: `c_${d}`,
        choreId: 'ch_1',
        kidId: 'maya',
        status: 'approved',
        submittedAt: ts
      };
    }
    const day7Ts = zonedDateTimeToUtcMs('2026-06-07', '16:00', tz)!;
    const day7Claim = {
      id: 'c_7',
      choreId: 'ch_1',
      kidId: 'maya',
      status: 'approved',
      submittedAt: day7Ts,
      wasOnTime: true,
      completedSteps: [true, true]
    };
    claims.c_7 = day7Claim;

    const roomData = {
      settings: { timeZone: tz },
      kids: {
        maya: {
          id: 'maya',
          name: 'Maya',
          streakCurrent: 6,
          streakBest: 6,
          streakShields: 0,
          streakShieldLastMilestone: 0,
          badges: { first_chore: 100 }
        }
      },
      chores: {
        ch_1: { id: 'ch_1', title: 'Clean Desk', valueDb: 5, assignmentType: 'bounty' }
      },
      choreClaims: claims,
      ledger: {
        l1: { id: 'l1', kidId: 'maya', type: 'chore_earned', amountDb: 22 }
      },
      redemptions: {
        r1: { id: 'r1', kidId: 'maya', costDb: 2, status: 'pending' }
      }
    };

    expect(computeServerKidBalance(roomData, 'maya')).toEqual({
      ledgerDb: 22,
      heldDb: 2,
      availableDb: 20
    });

    const effects = computeServerClaimApprovalEffects(roomData, day7Claim, 5, day7Ts);
    expect(effects.rtdbUpdates['data/kids/maya/streakCurrent']).toBe(7);
    expect(effects.rtdbUpdates['data/kids/maya/streakShields']).toBe(1);
    expect(effects.newBadges).toEqual(
      expect.arrayContaining([
        'streak_7',
        'shield_earner',
        'early_bird',
        'bounty_hunter',
        'checklist_champ',
        'saver_25'
      ])
    );

    const existingAlerts: Record<string, { id: string; createdAt: number }> = {};
    for (let i = 1; i <= 51; i++) {
      existingAlerts[`a_${i}`] = { id: `a_${i}`, createdAt: i * 100 };
    }
    const alertPatch = buildServerAlertUpdates(
      existingAlerts,
      {
        type: 'chore_approved',
        targetRole: 'kid',
        kidId: 'maya',
        title: 'Approved!',
        body: 'Clean Desk'
      },
      999_999
    );
    expect(alertPatch['alerts/a_1']).toBeNull();
    expect(alertPatch['alerts/a_2']).toBeNull();
    expect(alertPatch['alerts/a_3']).toBeUndefined();
  });

  it('validates proof image files, scaling dimensions, and expiry countdown', () => {
    expect(() => validateProofImageFile({ type: 'application/pdf', size: 1024 })).toThrow(/image file/i);
    expect(() => validateProofImageFile({ type: 'image/jpeg', size: 20 * 1024 * 1024 })).toThrow(/too large/i);
    expect(() => validateProofImageFile({ type: 'image/jpeg', size: 50_000 })).not.toThrow();

    expect(computeScaledDimensions(2400, 1200, 1200)).toEqual({ width: 1200, height: 600 });
    expect(computeScaledDimensions(800, 600, 1200)).toEqual({ width: 800, height: 600 });
    expect(formatPhotoExpiryCountdown(Date.now() + 14 * 86_400_000)).toContain('14 days');
  });
});
