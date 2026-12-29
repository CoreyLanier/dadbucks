import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase Web App configuration for Dadbucks (project: dadbucks-app).
 */
export const firebaseConfig: FirebaseOptions = {
  apiKey: 'AIzaSyC8LviMzlhv_OncmIjqogDvpf-7_WNkMf4',
  authDomain: 'dadbucks-app.firebaseapp.com',
  databaseURL: 'https://dadbucks-app-default-rtdb.firebaseio.com',
  projectId: 'dadbucks-app',
  storageBucket: 'dadbucks-app.firebasestorage.app',
  messagingSenderId: '505928203245',
  appId: '1:505928203245:web:f4873a6296beb20403c5e4'
};

/**
 * Optional: Google Cloud reCAPTCHA Enterprise site key registered under
 * Firebase Console -> App Check -> Apps -> reCAPTCHA Enterprise.
 * Leave blank ('') to skip App Check initialization during early setup.
 */
export const RECAPTCHA_SITE_KEY = '6LfmH0wuAAAAAMycX6kdvMc4OMU4UXMV1kgUERN6';

/**
 * Optional: Web Push certificate public key (VAPID key) from
 * Firebase Console -> Project Settings -> Cloud Messaging -> Web configuration.
 * Only needed if you later wire up a backend push sender for background Web Push;
 * in-app unread badges and live browser notifications work without it.
 */
export const DEFAULT_FCM_VAPID_KEY =
  'BM_-qpPSa7jWoVq2hO3Z3xdXLiVQGn70F37OtgC3PJE2rlLAoa18_t9xtUUDTkqfJ-YwdnTt6mVzNp7Co_M1hZ8';

/**
 * Cloud Functions region & toggle for Blaze atomic parent callables (`BLAZE-04`).
 * If a room is still on Firebase Spark (Functions not yet deployed) or offline,
 * `BlazeCallableClient` automatically falls back to multi-path RTDB updates.
 */
export const BLAZE_FUNCTIONS_REGION = 'us-central1';
export const ENABLE_BLAZE_CALLABLES = true;

export function isFirebaseConfigured(): boolean {
  const apiKey = firebaseConfig.apiKey ?? '';
  const dbUrl = firebaseConfig.databaseURL ?? '';
  const projectId = firebaseConfig.projectId ?? '';
  return (
    apiKey.length > 10 &&
    !apiKey.includes('REPLACE_WITH') &&
    dbUrl.startsWith('https://') &&
    !dbUrl.includes('REPLACE_WITH') &&
    projectId.length > 0 &&
    !projectId.includes('REPLACE_WITH')
  );
}
