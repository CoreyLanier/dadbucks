import confetti from 'canvas-confetti';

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

export function showBrowserNotification(title: string, body: string): void {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    new Notification(title, {
      body,
      icon: './icon.svg'
    });
  } catch {
    // Ignore notification API errors
  }
}
