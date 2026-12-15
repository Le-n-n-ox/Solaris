'use client';

import { useEffect, useRef, useState } from 'react';

type Props = {
  value: number;
  decimals?: number;
  /** Tween duration in ms. */
  duration?: number;
  className?: string;
};

/** Smoothly tweens to `value` (ease-out) instead of snapping; honours reduced motion. */
export function AnimatedNumber({ value, decimals = 0, duration = 600, className }: Props) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);
  const shownRef = useRef(value);

  useEffect(() => {
    if (!Number.isFinite(value)) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const from = shownRef.current;
    fromRef.current = from;
    const start = performance.now();
    let raf = 0;
    const step = (now: number): void => {
      const k = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = from + (value - from) * eased;
      shownRef.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <span className={`tabular-nums ${className ?? ''}`}>{shown.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>;
}
