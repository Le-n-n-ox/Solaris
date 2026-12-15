import { useEffect, useRef, useState } from 'react';

/** Returns `value`, but updates at most once per `ms` (trailing edge). Keeps 4 Hz sim data from re-rendering heavy charts. */
export function useThrottled<T>(value: T, ms: number): T {
  const [out, setOut] = useState(value);
  const latest = useRef(value);
  const last = useRef(0);
  latest.current = value;
  useEffect(() => {
    const now = performance.now();
    const wait = Math.max(0, ms - (now - last.current));
    const id = setTimeout(() => {
      last.current = performance.now();
      setOut(latest.current);
    }, wait);
    return () => clearTimeout(id);
  }, [value, ms]);
  return out;
}
