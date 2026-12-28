import { describe, expect, it } from 'vitest';
import { computeKidBalances } from '../engine/balances';
import { LocalDemoAdapter } from './localDemoAdapter';

describe('LocalDemoAdapter end-to-end flows', () => {
  it('handles chore submission -> reject -> resubmit -> approve with streak & badges', async () => {
    const adapter = new LocalDemoAdapter({ persistToStorage: false });
    const before = adapter.getDocSnapshot().data;
    const beforeBal = computeKidBalances(before, 'leo');

    // Submit a specific/everyone chore for Leo (chore_1 is Make Your Bed, 2 DB)
    const submitRes = await adapter.submitChore('chore_1', 'leo', 'All done!');
    expect(submitRes.autoApproved).toBe(false);

    const pendingClaim = Object.values(adapter.getDocSnapshot().data.choreClaims).find(
      (c) => c.choreId === 'chore_1' && c.kidId === 'leo'
    )!;
    expect(pendingClaim.status).toBe('pending_approval');

    // Parent rejects with feedback
    await adapter.resolveChoreClaim(pendingClaim.id, 'reject', { feedback: 'Straighten pillows' });
    expect(adapter.getDocSnapshot().data.choreClaims[pendingClaim.id].status).toBe('rejected');

    // Leo resubmits and parent approves with adjusted value
    await adapter.submitChore('chore_1', 'leo', 'Fixed pillows!');
    const approveRes = await adapter.resolveChoreClaim(pendingClaim.id, 'approve', { awardedDb: 4 });
    expect(Array.isArray(approveRes.newBadges)).toBe(true);

    const after = adapter.getDocSnapshot().data;
    const afterBal = computeKidBalances(after, 'leo');
    expect(afterBal.ledgerDb).toBe(beforeBal.ledgerDb + 4);
    expect(after.kids.leo.streakCurrent).toBe(before.kids.leo.streakCurrent + 1);
  });

  it('auto-approves autoApprove chores immediately', async () => {
    const adapter = new LocalDemoAdapter({ persistToStorage: false });
    const existing = adapter.getDocSnapshot().data.chores.chore_2;
    await adapter.upsertChore({ ...existing, autoApprove: true, valueDb: 2 });
    const beforeBal = computeKidBalances(adapter.getDocSnapshot().data, 'maya');
    const res = await adapter.submitChore('chore_2', 'maya', 'All set before bedtime');
    expect(res.autoApproved).toBe(true);
    expect(res.awardedDb).toBe(2);
    const afterBal = computeKidBalances(adapter.getDocSnapshot().data, 'maya');
    expect(afterBal.ledgerDb).toBe(beforeBal.ledgerDb + 2);
  });

  it('reserves DB on reward redemption, refunds on decline, debits on fulfill', async () => {
    const adapter = new LocalDemoAdapter({ persistToStorage: false });
    const initial = computeKidBalances(adapter.getDocSnapshot().data, 'maya');

    // Request reward worth 10 DB (rew_1)
    await adapter.requestRedemption('rew_1', 'maya', 'After homework');
    const held = computeKidBalances(adapter.getDocSnapshot().data, 'maya');
    expect(held.heldDb).toBe(initial.heldDb + 10);
    expect(held.availableDb).toBe(initial.availableDb - 10);

    const redId = Object.values(adapter.getDocSnapshot().data.redemptions).find(
      (r) => r.kidId === 'maya' && r.status === 'pending'
    )!.id;

    // Decline -> DB released back
    await adapter.resolveRedemption(redId, 'decline', 'Wait until weekend');
    const refunded = computeKidBalances(adapter.getDocSnapshot().data, 'maya');
    expect(refunded.heldDb).toBe(initial.heldDb);
    expect(refunded.availableDb).toBe(initial.availableDb);

    // Fulfill Leo's seeded pending redemption (10 DB)
    const leoBefore = computeKidBalances(adapter.getDocSnapshot().data, 'leo');
    await adapter.resolveRedemption('red_seed_1', 'fulfill');
    const leoAfter = computeKidBalances(adapter.getDocSnapshot().data, 'leo');
    expect(leoAfter.heldDb).toBe(0);
    expect(leoAfter.ledgerDb).toBe(leoBefore.ledgerDb - 10);
  });

  it('supports sibling transfers, IOUs, and snapshot save/restore', async () => {
    const adapter = new LocalDemoAdapter({ persistToStorage: false });
    const snap = await adapter.saveCloudSnapshot('Checkpoint Alpha');
    const mayaBefore = computeKidBalances(adapter.getDocSnapshot().data, 'maya');
    const leoBefore = computeKidBalances(adapter.getDocSnapshot().data, 'leo');

    await adapter.createKidRequest({
      type: 'transfer',
      fromKidId: 'maya',
      toKidId: 'leo',
      amountDb: 5,
      note: 'For helping clean'
    });
    const transferReq = Object.values(adapter.getDocSnapshot().data.requests)[0];
    await adapter.resolveKidRequest(transferReq.id, 'approve');
    expect(computeKidBalances(adapter.getDocSnapshot().data, 'maya').ledgerDb).toBe(mayaBefore.ledgerDb - 5);
    expect(computeKidBalances(adapter.getDocSnapshot().data, 'leo').ledgerDb).toBe(leoBefore.ledgerDb + 5);

    await adapter.createKidRequest({
      type: 'iou',
      fromKidId: 'leo',
      amountDb: 8,
      note: 'Need for movie night'
    });
    const iouReq = Object.values(adapter.getDocSnapshot().data.requests).find((r) => r.type === 'iou')!;
    await adapter.resolveKidRequest(iouReq.id, 'approve');
    expect(computeKidBalances(adapter.getDocSnapshot().data, 'leo').ledgerDb).toBe(leoBefore.ledgerDb + 13);

    // Restore snapshot brings balances back
    await adapter.restoreCloudSnapshot(snap.id);
    expect(computeKidBalances(adapter.getDocSnapshot().data, 'maya').ledgerDb).toBe(mayaBefore.ledgerDb);
    expect(computeKidBalances(adapter.getDocSnapshot().data, 'leo').ledgerDb).toBe(leoBefore.ledgerDb);
  });

  it('auto-approves 0 DB baseline habits with streak updates and blocks unsafe transfer approvals', async () => {
    const adapter = new LocalDemoAdapter({ persistToStorage: false });
    const habitId = await adapter.upsertChore({
      title: 'Graduated Bedtime Habit',
      icon: '🪥',
      valueDb: 0,
      assignmentType: 'everyone',
      assignedKidIds: [],
      scheduleType: 'daily',
      deadlineMode: 'none',
      autoApprove: true,
      archived: false
    });

    const before = adapter.getDocSnapshot().data;
    const beforeLedgerCount = Object.keys(before.ledger).length;
    const beforeBal = computeKidBalances(before, 'maya');

    const res = await adapter.submitChore(habitId, 'maya');
    expect(res.autoApproved).toBe(true);
    expect(res.awardedDb).toBe(0);

    const afterHabit = adapter.getDocSnapshot().data;
    expect(Object.keys(afterHabit.ledger).length).toBe(beforeLedgerCount); // no 0 DB ledger spam
    expect(afterHabit.kids.maya.streakCurrent).toBe(before.kids.maya.streakCurrent + 1);
    expect(computeKidBalances(afterHabit, 'maya').weeklyChoresCompleted).toBe(
      beforeBal.weeklyChoresCompleted + 1
    );

    // Request a transfer, drop sender balance with a fine, and ensure approval is blocked
    await adapter.createKidRequest({
      type: 'transfer',
      fromKidId: 'maya',
      toKidId: 'leo',
      amountDb: 10,
      note: 'Share'
    });
    const req = Object.values(afterHabit.requests).length
      ? Object.values(afterHabit.requests)[0]
      : Object.values(adapter.getDocSnapshot().data.requests)[0];
    await adapter.updateSettings({ allowNegativeBalance: true });
    await adapter.addManualLedgerEntry({
      kidId: 'maya',
      type: 'fine',
      amountDb: 20,
      note: 'Test drop'
    });
    await adapter.updateSettings({ allowNegativeBalance: false });

    await expect(adapter.resolveKidRequest(req.id, 'approve')).rejects.toThrow(
      /no longer has enough available Dadbucks/i
    );

    // Declining once succeeds, second resolve fails
    await adapter.resolveKidRequest(req.id, 'decline');
    await expect(adapter.resolveKidRequest(req.id, 'approve')).rejects.toThrow(
      /already been resolved/i
    );
  });
});
