'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSolarisContext } from '@/components/SolarisProvider';

export type TrailPoint = {
  h: number;
  solar: number;
  clinic: number;
  homes: number;
  shops: number;
  ev: number;
  charge: number;
  discharge: number;
  soc: number;
  load: number;
};

const TrailCtx = createContext<TrailPoint[]>([]);
const MAX = 240;
const EVERY_MS = 1500;

/**
 * Records a rolling trail of dispatch samples (≈1.5 s apart) for the dashboard charts.
 * Lives in the /simulation layout so the trail survives page changes. Re-renders consumers
 * only when a sample is added, never at the 4 Hz sim rate.
 */
export function SimTrailProvider({ children }: { children: ReactNode }) {
  const s = useSolarisContext();
  const sRef = useRef(s);
  sRef.current = s;
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const buf = useRef<TrailPoint[]>([]);

  useEffect(() => {
    const sample = (): void => {
      const { snap, paused } = sRef.current;
      if (paused) return;
      const a = snap.alloc;
      const p: TrailPoint = {
        h: snap.timeHrs,
        solar: snap.solarW,
        clinic: a.clinic,
        homes: a.homes,
        shops: a.shops,
        ev: a.ev,
        charge: a.batteryCharge,
        discharge: a.dischargeW,
        soc: snap.soc,
        load: a.clinic + a.homes + a.shops + a.ev,
      };
      const last = buf.current[buf.current.length - 1];
      // Day wrapped or the user scrubbed backwards: start a fresh trail.
      if (last !== undefined && p.h < last.h - 0.4) buf.current = [];
      buf.current = [...buf.current, p].slice(-MAX);
      setTrail(buf.current);
    };
    sample();
    const id = setInterval(sample, EVERY_MS);
    return () => clearInterval(id);
  }, []);

  return <TrailCtx.Provider value={trail}>{children}</TrailCtx.Provider>;
}

export function useTrail(): TrailPoint[] {
  return useContext(TrailCtx);
}
