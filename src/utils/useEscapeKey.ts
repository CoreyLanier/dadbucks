import { useEffect } from 'react';

export function useEscapeKey(onEscape: () => void, active = true): void {
  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onEscape();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onEscape, active]);
}
