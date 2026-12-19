import { describe, expect, it } from 'vitest';
import {
  constantTimeEqual,
  createPasswordRecord,
  validateUniquePasswords,
  verifyPassword
} from './crypto';

describe('crypto engine', () => {
  it('hashes and verifies a password with PBKDF2', async () => {
    const record = await createPasswordRecord('supersecret');
    expect(record.kdf).toBe('pbkdf2');
    expect(record.salt.length).toBe(32);
    expect(record.hash.length).toBe(64);
    expect(await verifyPassword('supersecret', record)).toBe(true);
    expect(await verifyPassword('wrongpass', record)).toBe(false);
  });

  it('produces unique salts and hashes for identical passwords', async () => {
    const a = await createPasswordRecord('samepass');
    const b = await createPasswordRecord('samepass');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it('performs constant-time comparison accurately', () => {
    expect(constantTimeEqual('abcd', 'abcd')).toBe(true);
    expect(constantTimeEqual('abcd', 'abce')).toBe(false);
    expect(constantTimeEqual('abcd', 'abc')).toBe(false);
  });

  it('enforces min length and strict uniqueness across parent and kids', () => {
    expect(
      validateUniquePasswords('dad123', [
        { name: 'Maya', password: 'maya1' },
        { name: 'Leo', password: 'leo2' }
      ])
    ).toEqual({ valid: true });

    expect(
      validateUniquePasswords('dad123', [
        { name: 'Maya', password: 'dad123' }
      ]).valid
    ).toBe(false);

    expect(
      validateUniquePasswords('dad123', [
        { name: 'Maya', password: 'same' },
        { name: 'Leo', password: 'same' }
      ]).valid
    ).toBe(false);

    expect(validateUniquePasswords('123', []).valid).toBe(false);
  });
});
