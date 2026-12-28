import { describe, expect, it } from 'vitest';
import { hashKioskPin, isValidKioskPin, verifyKioskPin } from './pin';

describe('kiosk Parent PIN helper', () => {
  it('validates 4-digit PINs strictly', () => {
    expect(isValidKioskPin('1234')).toBe(true);
    expect(isValidKioskPin('0000')).toBe(true);
    expect(isValidKioskPin('123')).toBe(false);
    expect(isValidKioskPin('12345')).toBe(false);
    expect(isValidKioskPin('12ab')).toBe(false);
  });

  it('hashes and verifies PINs scoped by roomId', async () => {
    const hash = await hashKioskPin('4829', 'LANIER');
    expect(hash).not.toBe('4829');
    expect(await verifyKioskPin('4829', 'LANIER', hash)).toBe(true);
    expect(await verifyKioskPin('4829', 'lanier', hash)).toBe(true);
    expect(await verifyKioskPin('1111', 'LANIER', hash)).toBe(false);
    expect(await verifyKioskPin('4829', 'OTHERROOM', hash)).toBe(false);
    expect(await verifyKioskPin('4829', 'LANIER', undefined)).toBe(false);
  });
});
