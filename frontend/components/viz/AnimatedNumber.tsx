'use client';

import { useEffect, useRef } from 'react';

type Props = {
  value: number;
  decimals?: number;
  /** Tween duration in ms. */
  duration?: number;
  className?: string;
};

/**
 * Tweens to `value` (ease-out) by writing straight to the DOM node, so a counter never
 * triggers React renders per frame (it used to, and starved the 3D canvas). Honours reduced motion.
 */
export function AnimatedNumber({ value, decimals = 0, duration = 600, className }: Props) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const shown = useRef(value);
  const fmt = (n: number): string => n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  useEffect(() => {
    const el = ref.current;
    if (el === null || !Number.isFinite(value)) return;
    const from = shown.current;
    if (Math.abs(value - from) < 0.5 * Math.pow(10, -decimals) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shown.current = value;
      el.textContent = fmt(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (now: number): void => {
      const k = Math.min(1, (now - start) / duration);
      const v = from + (value - from) * (1 - Math.pow(1 - k, 3));
      shown.current = v;
      el.textContent = fmt(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration, decimals]);

  return (
    <span ref={ref} className={`tabular-nums ${className ?? ''}`}>
      {fmt(value)}
    </span>
  );
}
