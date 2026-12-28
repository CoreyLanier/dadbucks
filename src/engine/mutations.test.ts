import { describe, expect, it } from 'vitest';
import { zonedDateTimeToUtcMs } from './chores';
import {
  buildBatchApproveClaimsMutation,
  buildCancelPendingKidRequestMutation,
  buildCancelPendingRedemptionMutation,
  buildClaimBountyMutation,
  buildCreateKidRequestMutation,
  buildRequestRedemptionMutation,
  buildResolveChoreClaimMutation,
  buildSetStreakPauseMutation,
  buildSubmitChoreMutation,
  buildUndoPendingChoreClaimMutation,
  buildUpdateKidProfileMutation,
  buildUpdateParentHandoffNoteMutation,
  buildUpsertChoreMutation
} from './mutations';
import { defaultSettings } from './normalize';
import type { RoomData } from '../types/dadbucks';

function makeRoom(overrides: Partial<RoomData> = {}): RoomData {
  return {
    settings: defaultSettings({ timeZone: 'America/Chicago' }),
    kidOrder: ['maya', 'leo'],
    kids: {
      maya: {
        id: 'maya',
        name: 'Maya',
        avatar: '🦊',
        color: '#10b981',
        streakCurrent: 6,
        streakBest: 6,
        streakShields: 1,
        streakShieldLastMilestone: 0,
        lastChoreDate: '2026-06-10',
        badges: {}
      },
      leo: {
        id: 'leo',
        name: 'Leo',
        avatar: '🦖',
        color: '#38bdf8',
        streakCurrent: 0,
        streakBest: 0,
        streakShields: 0,
        streakShieldLastMilestone: 0,
        badges: {}
      }
    },
    chores: {
      c_morning: {
        id: 'c_morning',
        title: 'Morning Launch',
        checklist: ['Make bed', 'Brush teeth', 'Pajamas away'],
        icon: '🛏️',
        valueDb: 1,
        assignmentType: 'everyone',
        assignedKidIds: [],
        scheduleType: 'daily',
        deadlineMode: 'none',
        autoApprove: false,
        archived: false,
        createdAt: 100
      },
      c_bounty: {
        id: 'c_bounty',
        title: 'Clean Car',
        icon: '🚗',
        valueDb: 10,
        assignmentType: 'bounty',
        assignedKidIds: [],
        scheduleType: 'weekly',
        deadlineMode: 'none',
        autoApprove: false,
        archived: false,
        createdAt: 100
      }
    },
    choreClaims: {},
    rewards: {
      rew_1: {
        id: 'rew_1',
        title: 'Movie Pick',
        icon: '🎬',
        costDb: 10,
        category: 'privileges',
        featured: true,
        active: true,
        createdAt: 100
      }
    },
    redemptions: {},
    requests: {},
    ledger: {
      l1: {
        id: 'l1',
        kidId: 'maya',
        type: 'chore_earned',
        amountDb: 20,
        note: 'Seed',
        createdAt: Date.UTC(2026, 5, 10, 15),
        createdBy: 'parent'
      }
    },
    ...overrides
  };
}

describe('shared mutations engine', () => {
  const tz = 'America/Chicago';

  it('never writes root updatedAt on kid-initiated mutations (RTDB rule safety)', () => {
    const room = makeRoom();
    const now = zonedDateTimeToUtcMs('2026-06-11', '08:00', tz)!;

    const bountyPlan = buildClaimBountyMutation(room, 'c_bounty', 'maya', now);
    expect(bountyPlan.rtdbUpdates.updatedAt).toBeUndefined();

    const submitPlan = buildSubmitChoreMutation(
      room,
      'c_morning',
      'maya',
      'Done!',
      [true, true, true],
      now
    );
    expect(submitPlan.rtdbUpdates.updatedAt).toBeUndefined();

    const redPlan = buildRequestRedemptionMutation(room, 'rew_1', 'maya', 'Tonight?', now);
    expect(redPlan.rtdbUpdates.updatedAt).toBeUndefined();
  });

  it('normalizes chore checklists and stores sanitized completedSteps on submission', () => {
    const room = makeRoom();
    const now = zonedDateTimeToUtcMs('2026-06-11', '08:00', tz)!;

    const upserted = buildUpsertChoreMutation(
      room,
      {
        title: 'Bedtime Reset',
        icon: '🪥',
        checklist: ['  Brush teeth  ', '', 'Hamper'],
        valueDb: 0,
        assignmentType: 'everyone',
        assignedKidIds: [],
        scheduleType: 'daily',
        deadlineMode: 'none',
        autoApprove: false,
        archived: false
      },
      now
    );
    const saved = upserted.nextData.chores[upserted.result];
    expect(saved.checklist).toEqual(['Brush teeth', 'Hamper']);
    expect(saved.valueDb).toBe(0);

    const submitted = buildSubmitChoreMutation(
      upserted.nextData,
      upserted.result,
      'maya',
      'Ready for bed',
      [true, true, true], // extra element should clamp to checklist length (2)
      now
    );
    const claim = Object.values(submitted.nextData.choreClaims)[0];
    expect(claim.completedSteps).toEqual([true, true]);
  });

  it('freezes elapsed Vacation Pause dates on resume and bridges streaks without spending shields', () => {
    const room = makeRoom();
    const fri = zonedDateTimeToUtcMs('2026-06-11', '09:00', tz)!;
    const sun = zonedDateTimeToUtcMs('2026-06-13', '18:00', tz)!;
    const mon = zonedDateTimeToUtcMs('2026-06-14', '08:30', tz)!;

    // Pause Friday morning -> Resume Sunday evening (excuses 2026-06-11, 12, 13)
    const paused = buildSetStreakPauseMutation(room, true, 'Camping Trip', fri);
    expect(paused.nextData.settings.streakPauseActive).toBe(true);
    expect(paused.nextData.settings.streakPauseStartedDate).toBe('2026-06-11');

    const resumed = buildSetStreakPauseMutation(paused.nextData, false, undefined, sun);
    expect(resumed.nextData.settings.streakPauseActive).toBe(false);
    expect(resumed.nextData.settings.streakPauseDates).toEqual([
      '2026-06-11',
      '2026-06-12',
      '2026-06-13'
    ]);

    // Maya submits Monday -> parent approves -> streak advances 6 -> 7, earns 2nd shield, burns 0 shields!
    const submitted = buildSubmitChoreMutation(resumed.nextData, 'c_morning', 'maya', '', [true, true, true], mon);
    const claimId = Object.keys(submitted.nextData.choreClaims)[0];
    const approved = buildResolveChoreClaimMutation(submitted.nextData, claimId, 'approve', undefined, mon + 60_000);

    const maya = approved.nextData.kids.maya;
    expect(maya.streakCurrent).toBe(7);
    expect(maya.streakBest).toBe(7);
    expect(maya.streakShields).toBe(2); // started with 1, spent 0, earned 1 at day 7!
    expect(maya.streakShieldDates).toBeUndefined();
    expect(maya.badges.streak_7).toBeDefined();
  });

  it('auto-deploys a Streak Shield on an unpaused missed day during autoApprove and writes shield fields', () => {
    const room = makeRoom({
      chores: {
        c_auto: {
          id: 'c_auto',
          title: 'Bedtime Reset',
          icon: '🪥',
          valueDb: 1,
          assignmentType: 'everyone',
          assignedKidIds: [],
          scheduleType: 'daily',
          deadlineMode: 'none',
          autoApprove: true,
          archived: false,
          createdAt: 100
        }
      }
    });

    // Maya last worked 2026-06-10 (streak 6, 1 shield). Skips 2026-06-11, completes 2026-06-12.
    const day12 = zonedDateTimeToUtcMs('2026-06-12', '20:00', tz)!;
    const plan = buildSubmitChoreMutation(room, 'c_auto', 'maya', undefined, undefined, day12);

    expect(plan.result.autoApproved).toBe(true);
    expect(plan.result.shieldUsed).toBe(true);
    expect(plan.result.shieldEarned).toBe(true); // reached day 7 immediately after shield saved day 6!
    expect(plan.nextData.kids.maya.streakCurrent).toBe(7);
    expect(plan.nextData.kids.maya.streakShields).toBe(1); // 1 - 1 used + 1 earned at day 7
    expect(plan.nextData.kids.maya.streakShieldDates).toEqual(['2026-06-11']);
    expect(plan.rtdbUpdates['data/kids/maya/streakShields']).toBe(1);
    expect(plan.rtdbUpdates['data/kids/maya/streakShieldDates']).toEqual(['2026-06-11']);
  });

  it('batch-approves multiple pending claims atomically with actor attribution', () => {
    const room = makeRoom();
    const day1 = zonedDateTimeToUtcMs('2026-06-11', '08:00', tz)!;
    const day2 = zonedDateTimeToUtcMs('2026-06-12', '08:00', tz)!;

    const s1 = buildSubmitChoreMutation(room, 'c_morning', 'maya', undefined, [true, true, true], day1);
    const s2 = buildSubmitChoreMutation(s1.nextData, 'c_bounty', 'maya', undefined, undefined, day2);
    const claimIds = Object.keys(s2.nextData.choreClaims);

    const batch = buildBatchApproveClaimsMutation(
      s2.nextData,
      claimIds,
      { uid: 'parent-2', label: 'Mom' },
      day2 + 60_000
    );

    expect(batch.result.approvedCount).toBe(2);
    expect(batch.result.totalDb).toBe(11); // 1 DB morning + 10 DB bounty
    expect(batch.nextData.kids.maya.streakCurrent).toBe(8); // 6 -> 7 -> 8 across both days
    for (const cid of claimIds) {
      expect(batch.nextData.choreClaims[cid].actorLabel).toBe('Mom');
    }
    const ledgerEntries = Object.values(batch.nextData.ledger).filter(
      (e) => e.actorLabel === 'Mom'
    );
    expect(ledgerEntries.length).toBe(2);
  });

  it('supports kid undo/cancel of pending submissions, redemptions, and requests without root updatedAt', () => {
    const room = makeRoom();
    const now = zonedDateTimeToUtcMs('2026-06-11', '09:00', tz)!;

    // Chore undo
    const sub = buildSubmitChoreMutation(room, 'c_morning', 'maya', undefined, [true, true, true], now);
    const claimId = Object.keys(sub.nextData.choreClaims)[0];
    expect(() => buildUndoPendingChoreClaimMutation(sub.nextData, claimId, 'leo')).toThrow(
      /only undo your own/i
    );
    const undone = buildUndoPendingChoreClaimMutation(sub.nextData, claimId, 'maya');
    expect(undone.nextData.choreClaims[claimId]).toBeUndefined();
    expect(undone.rtdbUpdates.updatedAt).toBeUndefined();
    expect(undone.rtdbUpdates[`data/choreClaims/${claimId}`]).toBeNull();

    // Redemption cancel
    const red = buildRequestRedemptionMutation(room, 'rew_1', 'maya', undefined, now);
    const redId = Object.keys(red.nextData.redemptions)[0];
    const cancelledRed = buildCancelPendingRedemptionMutation(red.nextData, redId, 'maya');
    expect(cancelledRed.nextData.redemptions[redId]).toBeUndefined();
    expect(cancelledRed.rtdbUpdates.updatedAt).toBeUndefined();

    // Transfer request cancel
    const req = buildCreateKidRequestMutation(
      room,
      { type: 'transfer', fromKidId: 'maya', toKidId: 'leo', amountDb: 5, note: 'Thanks' },
      now
    );
    const reqId = Object.keys(req.nextData.requests)[0];
    const cancelledReq = buildCancelPendingKidRequestMutation(req.nextData, reqId, 'maya');
    expect(cancelledReq.nextData.requests[reqId]).toBeUndefined();
    expect(cancelledReq.rtdbUpdates.updatedAt).toBeUndefined();
  });

  it('updates kid uiMode and co-parent handoff note with attribution', () => {
    const room = makeRoom();
    const now = Date.UTC(2026, 5, 11, 12, 0, 0);

    const uiPlan = buildUpdateKidProfileMutation(room, 'leo', { uiMode: 'junior' }, now);
    expect(uiPlan.nextData.kids.leo.uiMode).toBe('junior');
    expect(uiPlan.rtdbUpdates['data/kids/leo/uiMode']).toBe('junior');

    const handoff = buildUpdateParentHandoffNoteMutation(
      uiPlan.nextData,
      'Ice cream promised Saturday if rooms stay tidy.',
      { uid: 'p1', label: 'Dad' },
      now
    );
    expect(handoff.nextData.settings.parentHandoffNote).toBe(
      'Ice cream promised Saturday if rooms stay tidy.'
    );
    expect(handoff.nextData.settings.parentHandoffUpdatedBy).toBe('Dad');
    expect(handoff.rtdbUpdates['data/settings/parentHandoffUpdatedBy']).toBe('Dad');
  });
});
