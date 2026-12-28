import confetti from 'canvas-confetti';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

const FEEDBACK_PREFS_KEY = 'dadbucks_feedback_prefs_v1';

export interface FeedbackPrefs {
  sound: boolean;
  haptics: boolean;
}

export function getFeedbackPrefs(): FeedbackPrefs {
  if (typeof localStorage === 'undefined') return { sound: true, haptics: true };
  try {
    const raw = localStorage.getItem(FEEDBACK_PREFS_KEY);
    if (!raw) return { sound: true, haptics: true };
    const parsed = JSON.parse(raw) as Partial<FeedbackPrefs>;
    return {
      sound: parsed.sound !== false,
      haptics: parsed.haptics !== false
    };
  } catch {
    return { sound: true, haptics: true };
  }
}

export function setFeedbackPrefs(patch: Partial<FeedbackPrefs>): FeedbackPrefs {
  const next = { ...getFeedbackPrefs(), ...patch };
  try {
    localStorage.setItem(FEEDBACK_PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function triggerHaptic(ms = 18): void {
  try {
    if (!getFeedbackPrefs().haptics) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore
  }
}

export function playSuccessChime(): void {
  try {
    if (typeof window === 'undefined') return;
    if (!getFeedbackPrefs().sound) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.08, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };
    playTone(587.33, 0, 0.14); // D5
    playTone(880.0, 0.09, 0.2); // A5
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 450);
  } catch {
    // Safe no-op in headless/test environments
  }
}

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
  playSuccessChime();
  triggerHaptic(22);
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
    icon: './icon-192.png',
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
