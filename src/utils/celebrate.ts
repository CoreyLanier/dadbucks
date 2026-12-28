import confetti from 'canvas-confetti';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') {
    return perm;
  }
  return 'unsupported';
}

export function fireConfetti(): void {
  try {
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    confetti({
      particleCount: 70,
      spread: 68,
      origin: { y: 0.65 },
      colors: ['#10b981', '#f59e0b', '#38bdf8', '#fde047']
    });
  } catch {
    // Safe no-op in headless/test environments
  }
}

export function showBrowserNotification(
  title: string,
  body: string,
  options?: { tag?: string }
): void {
  if (getNotificationPermissionState() !== 'granted') return;
  const notifOptions: NotificationOptions = {
    body,
    icon: './icon.svg',
    tag: options?.tag
  };

  try {
    new Notification(title, notifOptions);
  } catch {
    // Mobile PWAs (e.g., Android Chrome) disallow the Notification constructor
    // and require ServiceWorkerRegistration.showNotification() instead.
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.showNotification(title, notifOptions))
          .catch(() => {});
      }
    } catch {
      // Ignore notification API errors
    }
  }
}
