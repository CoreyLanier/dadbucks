import { describe, expect, it } from 'vitest';
import {
  computeEconomyHealth,
  computeGoalMatchBreakdown,
  computeHabitGraduationSuggestions,
  priceNamedBigGoal
} from './economy';
import { defaultSettings } from './normalize';
import type { RoomData } from '../types/dadbucks';

function makeBaseRoom(overrides: Partial<RoomData> = {}): RoomData {
  return {
    settings: defaultSettings({ timeZone: 'America/Chicago' }),
    kidOrder: ['maya', 'leo'],
    kids: {
      maya: {
        id: 'maya',
        name: 'Maya',
        avatar: '🦊',
        color: '#10b981',
        streakCurrent: 0,
        streakBest: 0,
        badges: {}
      },
      leo: {
        id: 'leo',
        name: 'Leo',
        avatar: '🦖',
        color: '#38bdf8',
        streakCurrent: 0,
        streakBest: 0,
        badges: {}
      }
    },
    chores: {
      c_bed: {
        id: 'c_bed',
        title: 'Morning Launch',
        icon: '🛏️',
        valueDb: 2,
        assignmentType: 'everyone',
        assignedKidIds: [],
        scheduleType: 'daily',
        deadlineMode: 'none',
        autoApprove: false,
        archived: false,
        createdAt: 100
      },
      c_dish: {
        id: 'c_dish',
        title: 'Dishwasher',
        icon: '🍽️',
        valueDb: 7,
        assignmentType: 'specific',
        assignedKidIds: ['maya'],
        scheduleType: 'daily',
        deadlineMode: 'soft',
        dueTime: '20:00',
        onTimeBonusDb: 3, // > 33% warning trigger
        latePenaltyDb: 0,
        autoApprove: false,
        archived: false,
        createdAt: 100
      }
    },
    choreClaims: {},
    rewards: {
      r_screen: {
        id: 'r_screen',
        title: 'Solo Screen Time',
        icon: '📱',
        costDb: 24,
        category: 'screen_time',
        featured: true, // warning trigger
        active: true,
        createdAt: 100
      },
      r_cash: {
        id: 'r_cash',
        title: 'Cash Out $5',
        icon: '💵',
        costDb: 100,
        category: 'cash_out',
        featured: true, // critical trigger
        active: true,
        createdAt: 100
      }
    },
    redemptions: {},
    requests: {},
    ledger: {},
    ...overrides
  };
}

describe('economy engine', () => {
  it('prices Named Big Goals across all three Central Bank tiers', () => {
    const small = priceNamedBigGoal(15);
    expect(small.tier).toBe('small');
    expect(small.rateDbPerUsd).toBe(20);
    expect(small.targetDb).toBe(300);
    expect(small.warning).toBeDefined();

    const medium = priceNamedBigGoal(25);
    expect(medium.tier).toBe('medium');
    expect(medium.rateDbPerUsd).toBe(12);
    expect(medium.targetDb).toBe(300);
    expect(medium.savingsVsCashDb).toBe(200);
    expect(medium.warning).toBeUndefined();

    const large = priceNamedBigGoal(50);
    expect(large.tier).toBe('large');
    expect(large.rateDbPerUsd).toBe(10);
    expect(large.targetDb).toBe(500);
    expect(large.savingsVsCashDb).toBe(500);
    expect(large.warning).toBeUndefined();
  });

  it('computes Goal-Locked Parent Savings Match breakdown safely', () => {
    expect(
      computeGoalMatchBreakdown({
        title: 'LEGO',
        icon: '🧱',
        targetDb: 300,
        parentApproved: false,
        parentMatchPct: 20
      })
    ).toMatchObject({ hasActiveMatch: false, matchDb: 0, kidShareDb: 300 });

    expect(
      computeGoalMatchBreakdown({
        title: 'LEGO',
        icon: '🧱',
        targetDb: 300,
        parentApproved: true,
        parentMatchPct: 20
      })
    ).toMatchObject({ hasActiveMatch: true, matchDb: 60, kidShareDb: 240 });

    // Clamps match % at 50%
    expect(
      computeGoalMatchBreakdown({
        title: 'Scooter',
        icon: '🛴',
        targetDb: 500,
        parentApproved: true,
        parentMatchPct: 90
      })
    ).toMatchObject({ hasActiveMatch: true, parentMatchPct: 50, matchDb: 250, kidShareDb: 250 });
  });

  it('flags inflation warnings across velocity, rewards, bonuses, and chore ratios', () => {
    const now = Date.UTC(2026, 5, 10, 15, 0, 0);
    const room = makeBaseRoom({
      chores: {
        ...makeBaseRoom().chores,
        c_big: {
          id: 'c_big',
          title: 'Big Daily',
          icon: '🧹',
          valueDb: 6,
          assignmentType: 'specific',
          assignedKidIds: ['maya'],
          scheduleType: 'daily',
          deadlineMode: 'none',
          autoApprove: false,
          archived: false,
          createdAt: 100
        }
      },
      ledger: {
        b1: {
          id: 'b1',
          kidId: 'maya',
          type: 'bonus',
          amountDb: 15,
          note: 'Big bonus',
          createdAt: now,
          createdBy: 'parent'
        }
      }
    });

    const report = computeEconomyHealth(room, now);
    expect(report.overallStatus).toBe('warning');
    const maya = report.kids.find((k) => k.kidId === 'maya')!;
    expect(maya.routineBaseWeeklyDb).toBe(14 + 49 + 42); // 105 DB/wk > 85 ceiling
    expect(maya.status).toBe('warning');
    expect(report.warnings.some((w) => w.id === 'vel_maya')).toBe(true);
    expect(report.warnings.some((w) => w.id === 'bon_maya')).toBe(true);
    expect(report.warnings.some((w) => w.id === 'rew_feat_r_screen')).toBe(true);
    expect(report.warnings.some((w) => w.id === 'rew_cd_r_screen')).toBe(true);
    expect(report.warnings.some((w) => w.id === 'rew_cash_r_cash')).toBe(true);
    expect(report.warnings.some((w) => w.id === 'ch_bon_c_dish')).toBe(true);
  });

  it('suggests habit auto-approve and step-down graduation', () => {
    const now = Date.UTC(2026, 5, 15, 12, 0, 0);
    const claims: RoomData['choreClaims'] = {};
    for (let i = 0; i < 6; i++) {
      claims[`cl_${i}`] = {
        id: `cl_${i}`,
        choreId: 'c_bed',
        periodKey: `2026-06-0${i + 1}`,
        kidId: 'maya',
        status: 'approved',
        submittedAt: now - i * 86_400_000
      };
    }

    const room = makeBaseRoom({ choreClaims: claims });
    const grad1 = computeHabitGraduationSuggestions(room, now);
    expect(grad1.suggestions.some((s) => s.choreId === 'c_bed' && s.action === 'enable_auto_approve')).toBe(true);

    // Once autoApprove is on and completed >= 10 times in 30d -> suggest stepping down 2 -> 1 DB
    for (let i = 6; i < 11; i++) {
      claims[`cl_${i}`] = {
        id: `cl_${i}`,
        choreId: 'c_bed',
        periodKey: `2026-06-${10 + i}`,
        kidId: 'maya',
        status: 'approved',
        submittedAt: now - i * 86_400_000
      };
    }
    const autoRoom = makeBaseRoom({
      chores: {
        c_bed: { ...makeBaseRoom().chores.c_bed, autoApprove: true }
      },
      choreClaims: claims
    });
    const grad2 = computeHabitGraduationSuggestions(autoRoom, now);
    expect(grad2.suggestions.some((s) => s.choreId === 'c_bed' && s.action === 'step_down_db' && s.nextValueDb === 1)).toBe(true);
  });
});
