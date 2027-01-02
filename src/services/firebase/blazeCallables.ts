import type { FirebaseApp } from 'firebase/app';
import { BLAZE_FUNCTIONS_REGION, ENABLE_BLAZE_CALLABLES } from '../../config/firebase';

export type BlazeCallableName =
  | 'atomicResolveChoreClaim'
  | 'atomicBatchApproveClaims'
  | 'atomicResolveRedemption'
  | 'atomicResolveKidRequest'
  | 'signInKidWithPin'
  | 'resolveKidGoogleSignIn';

/**
 * Distinguishes authoritative server business/auth rejections (which MUST surface to the parent
 * and prevent double-credits) from Spark-tier undeployed / offline transport failures
 * (which safely fall back to client RTDB multi-path updates).
 */
export function isCallableBusinessError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code).toLowerCase()
      : '';
  return (
    code.includes('failed-precondition') ||
    code.includes('permission-denied') ||
    code.includes('unauthenticated') ||
    code.includes('invalid-argument') ||
    code.includes('already-exists') ||
    code.includes('out-of-range') ||
    code.includes('resource-exhausted')
  );
}

export function normalizeCallableError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return new Error(String((err as { message?: unknown }).message));
  }
  return new Error(String(err));
}

export class BlazeCallableClient {
  private unavailableForSession = false;

  constructor(private readonly enabled = ENABLE_BLAZE_CALLABLES) {}

  isAvailable(): boolean {
    if (!this.enabled || this.unavailableForSession) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    return true;
  }

  resetAvailability(): void {
    this.unavailableForSession = false;
  }

  /**
   * Attempts an atomic Blaze Cloud Function callable via lazy-loaded `firebase/functions`.
   * - Returns `{ handled: true, data }` when the callable succeeds.
   * - Throws immediately on server business/precondition/auth errors (e.g., concurrent co-parent
   *   already resolved the claim or sender lacks funds).
   * - Marks callables unavailable for the session and returns `{ handled: false }` when
   *   Functions are not deployed yet (Spark tier) or unreachable due to network/CORS.
   */
  async tryInvoke<TReq extends Record<string, unknown>, TRes>(
    app: FirebaseApp | null,
    name: BlazeCallableName,
    payload: TReq
  ): Promise<{ handled: true; data: TRes } | { handled: false }> {
    if (!app || !this.isAvailable()) {
      return { handled: false };
    }
    try {
      const fnMod = await import('firebase/functions');
      const functions = fnMod.getFunctions(app, BLAZE_FUNCTIONS_REGION);
      const callable = fnMod.httpsCallable<TReq, TRes>(functions, name);
      const response = await callable(payload);
      return { handled: true, data: response.data };
    } catch (err) {
      if (isCallableBusinessError(err)) {
        throw normalizeCallableError(err);
      }
      this.unavailableForSession = true;
      return { handled: false };
    }
  }
}
