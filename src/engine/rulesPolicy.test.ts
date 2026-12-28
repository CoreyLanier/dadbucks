import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Firebase security rules policy invariants (QA-04)', () => {
  const dbRulesRaw = readFileSync(resolve(process.cwd(), 'database.rules.json'), 'utf8');
  const dbRules = JSON.parse(dbRulesRaw) as { rules: Record<string, unknown> };
  const storageRulesRaw = readFileSync(resolve(process.cwd(), 'storage.rules'), 'utf8');

  it('locks down root RTDB reads/writes and restricts parent-only goal & token fields', () => {
    expect(dbRules.rules['.read']).toBe(false);
    expect(dbRules.rules['.write']).toBe(false);

    const rooms = dbRules.rules.rooms as Record<string, Record<string, unknown>>;
    expect(rooms['.read']).toBe(false);
    expect(rooms['.write']).toBe(false);

    const room = rooms['$roomId'] as Record<string, Record<string, unknown>>;
    const updatedAt = room.updatedAt as Record<string, string>;
    expect(updatedAt['.write']).toContain("sign_in_provider != 'anonymous'");

    const dataNode = room.data as Record<string, Record<string, unknown>>;
    const kidNode = (dataNode.kids as Record<string, Record<string, unknown>>)['$kidId'];
    const customGoal = kidNode.customGoal as Record<string, Record<string, string>>;

    expect(customGoal.parentApproved['.validate']).toContain("sign_in_provider != 'anonymous'");
    expect(customGoal.parentMatchPct['.validate']).toContain("sign_in_provider != 'anonymous'");
    expect(customGoal.parentMatchPct['.validate']).toContain('<= 50');
    expect(customGoal['$other']['.validate']).toBe(false);

    const fcmTokens = (room.fcmTokens as Record<string, Record<string, unknown>>)['$uid'];
    expect(fcmTokens['.write']).toContain('auth.uid == $uid');
    expect((fcmTokens['$other'] as Record<string, unknown>)['.validate']).toBe(false);
  });

  it('enforces auth, image MIME type, and 2 MB cap on Cloud Storage photo proofs', () => {
    expect(storageRulesRaw).toContain('match /rooms/{roomId}/proofs/{fileName}');
    expect(storageRulesRaw).toContain('request.auth != null');
    expect(storageRulesRaw).toContain('2 * 1024 * 1024');
    expect(storageRulesRaw).toContain('image/(jpeg|png|webp)');
    expect(storageRulesRaw).toContain('allow read, write: if false');
  });
});
