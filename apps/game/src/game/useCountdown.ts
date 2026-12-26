import { useEffect, useRef, useState } from 'react';

const TICK = 250;

/**
 * Secondes restantes, ou null sans limite. Repart à chaque changement de `turn`.
 * Le temps s'arrête quand l'application n'est pas à l'écran.
 */
export function useCountdown(seconds: number | null, turn: string, onEnd: () => void): number | null {
  const [left, setLeft] = useState(seconds);
  const end = useRef(onEnd);
  end.current = onEnd;

  useEffect(() => {
    setLeft(seconds);
    if (seconds === null) return;
    let remaining = seconds * 1000;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      if (!document.hidden) remaining -= now - last;
      last = now;
      setLeft(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining <= 0) {
        clearInterval(timer);
        end.current();
      }
    }, TICK);
    return () => clearInterval(timer);
  }, [seconds, turn]);

  return left;
}
