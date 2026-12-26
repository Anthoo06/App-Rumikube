import { useLayoutEffect, type RefObject } from 'react';

/** Donne aux tuiles la plus grande de ces largeurs qui tient sans défiler, ou la dernière. */
export function useFit(ref: RefObject<HTMLElement | null>, widths: readonly number[], content: unknown): void {
  useLayoutEffect(() => {
    const element = ref.current!;
    const fit = () => {
      for (const width of widths) {
        element.style.setProperty('--tile-width', `${width}px`);
        if (element.scrollHeight <= element.clientHeight) return;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, widths, content]);
}
