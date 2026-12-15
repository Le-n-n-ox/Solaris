import type { CSSProperties, ReactNode } from 'react';

/** Staggered entrance. `i` is the stagger index (70 ms steps). */
export function Reveal({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  return (
    <div className={`reveal h-full ${className ?? ''}`} style={{ '--i': i } as CSSProperties}>
      {children}
    </div>
  );
}
