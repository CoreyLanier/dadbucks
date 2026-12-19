import type { PasswordRecord } from '../types/dadbucks';

export const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashPasswordPbkdf2(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256'
    },
    baseKey,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function createPasswordRecord(password: string): Promise<PasswordRecord> {
  const salt = generateSaltHex(16);
  const hash = await hashPasswordPbkdf2(password, salt);
  return { salt, hash, kdf: 'pbkdf2' };
}

export async function verifyPassword(
  password: string,
  record: { salt: string; hash: string }
): Promise<boolean> {
  if (!password || !record.salt || !record.hash) return false;
  const computed = await hashPasswordPbkdf2(password, record.salt);
  return constantTimeEqual(computed, record.hash);
}

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Ensures the parent password and every kid password meet minimum length
 * and are strictly distinct from each other (since the unified login form
 * auto-routes based on which password matches).
 */
export function validateUniquePasswords(
  adultPassword: string,
  kids: Array<{ name: string; password: string }>,
  options?: { allowBlankAdult?: boolean; allowBlankKids?: boolean }
): PasswordValidationResult {
  const seen = new Map<string, string>();

  const check = (label: string, raw: string, allowBlank: boolean): string | null => {
    const trimmed = raw;
    if (!trimmed) {
      return allowBlank ? null : `${label} password is required.`;
    }
    if (trimmed.length < 4) {
      return `${label} password must be at least 4 characters.`;
    }
    const existing = seen.get(trimmed);
    if (existing) {
      return `${label} password must be different from ${existing}'s password.`;
    }
    seen.set(trimmed, label);
    return null;
  };

  const adultErr = check('Parent', adultPassword, Boolean(options?.allowBlankAdult));
  if (adultErr) return { valid: false, error: adultErr };

  for (const kid of kids) {
    const name = kid.name.trim() || 'Kid';
    const err = check(name, kid.password, Boolean(options?.allowBlankKids));
    if (err) return { valid: false, error: err };
  }

  return { valid: true };
}
