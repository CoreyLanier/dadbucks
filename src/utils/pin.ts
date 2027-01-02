/**
 * Lightweight 4-digit Parent PIN hashing helper for Shared-Tablet Kiosk Mode.
 * Uses Web Crypto SHA-256 salted with roomId (falls back cleanly if subtle is absent).
 */
export function isValidKioskPin(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fallbackHash(input: string): string {
  // Deterministic non-cryptographic fallback solely for environments without crypto.subtle
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashKioskPin(pin: string, roomId: string): Promise<string> {
  const cleanPin = pin.trim();
  if (!isValidKioskPin(cleanPin)) {
    throw new Error('Parent PIN must be exactly 4 digits.');
  }
  const payload = `dadbucks-kiosk-v1:${roomId.trim().toUpperCase()}:${cleanPin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return bytesToHex(new Uint8Array(digest));
  }
  return fallbackHash(payload);
}

export async function verifyKioskPin(
  pin: string,
  roomId: string,
  expectedHash: string | undefined
): Promise<boolean> {
  if (!expectedHash || !isValidKioskPin(pin)) return false;
  const computed = await hashKioskPin(pin, roomId);
  return computed === expectedHash;
}

export async function hashKidPin(
  pin: string,
  roomId: string,
  kidId: string
): Promise<string> {
  const cleanPin = pin.trim();
  if (!isValidKioskPin(cleanPin)) {
    throw new Error('Kid PIN must be exactly 4 digits.');
  }
  const payload = `dadbucks-kid-pin-v1:${roomId.trim().toUpperCase()}:${kidId.trim()}:${cleanPin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return bytesToHex(new Uint8Array(digest));
  }
  return fallbackHash(payload);
}
