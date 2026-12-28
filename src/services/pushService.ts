import type { FirebaseApp } from 'firebase/app';

export function isPushApiSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

/**
 * Registers the isolated FCM background service worker and retrieves a Web Push token
 * for this device (BLAZE-02). Dynamically imports `firebase/messaging` so Spark/demo
 * bundles stay lean.
 */
export async function registerDevicePushToken(
  app: FirebaseApp,
  vapidKey: string
): Promise<string> {
  const cleanKey = vapidKey.trim();
  if (!cleanKey) {
    throw new Error('Add your Firebase Cloud Messaging Web Push VAPID key in Room Settings first.');
  }
  if (!isPushApiSupported()) {
    throw new Error('Background Web Push is not supported in this browser.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  const messagingMod = await import('firebase/messaging');
  const supported = await messagingMod.isSupported();
  if (!supported) {
    throw new Error('Firebase Cloud Messaging is not supported on this device/browser.');
  }

  const swReg = await navigator.serviceWorker.register('./firebase-messaging-sw.js', {
    scope: './firebase-cloud-messaging-push-scope'
  });

  const messaging = messagingMod.getMessaging(app);
  const token = await messagingMod.getToken(messaging, {
    vapidKey: cleanKey,
    serviceWorkerRegistration: swReg
  });

  if (!token) {
    throw new Error('Could not obtain a Web Push token from Firebase Messaging.');
  }
  return token;
}
