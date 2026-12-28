import { beforeEach, describe, expect, it } from 'vitest';
import {
  getAlertReadKey,
  loadLastReadAlertsAt,
  saveLastReadAlertsAt
} from './offlineStore';

describe('offlineStore alert read persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('initializes and persists a sensible default on first load so history does not flood', () => {
    const session = { mode: 'firebase' as const, roomId: 'FAM1', role: 'parent' as const };
    const first = loadLastReadAlertsAt(session, 1_700_000_000_000);
    expect(first).toBe(1_700_000_000_000);

    // Subsequent reload preserves the earlier watermark instead of jumping to Date.now()
    const reloaded = loadLastReadAlertsAt(session, 1_700_000_500_000);
    expect(reloaded).toBe(1_700_000_000_000);
  });

  it('persists separate read watermarks per room, role, and kid', () => {
    const parentRoomA = { mode: 'firebase' as const, roomId: 'ROOMA', role: 'parent' as const };
    const kidMaya = { mode: 'firebase' as const, roomId: 'ROOMA', role: 'kid' as const, kidId: 'maya' };
    const kidLeo = { mode: 'firebase' as const, roomId: 'ROOMA', role: 'kid' as const, kidId: 'leo' };
    const parentRoomB = { mode: 'firebase' as const, roomId: 'ROOMB', role: 'parent' as const };

    expect(new Set([
      getAlertReadKey(parentRoomA),
      getAlertReadKey(kidMaya),
      getAlertReadKey(kidLeo),
      getAlertReadKey(parentRoomB)
    ]).size).toBe(4);

    saveLastReadAlertsAt(parentRoomA, 1000);
    saveLastReadAlertsAt(kidMaya, 2000);
    saveLastReadAlertsAt(kidLeo, 3000);
    saveLastReadAlertsAt(parentRoomB, 4000);

    expect(loadLastReadAlertsAt(parentRoomA, 9999)).toBe(1000);
    expect(loadLastReadAlertsAt(kidMaya, 9999)).toBe(2000);
    expect(loadLastReadAlertsAt(kidLeo, 9999)).toBe(3000);
    expect(loadLastReadAlertsAt(parentRoomB, 9999)).toBe(4000);
  });
});
