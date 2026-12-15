import type { ReactNode } from 'react';
import { AnimatedNumber } from './AnimatedNumber';

type Props = { icon: ReactNode; label: string; value: number; unit: string; color: string; decimals?: number; hint?: string };

export function KpiTile({ icon, label, value, unit, color, decimals = 0, hint }: Props) {
  return (
    <div className="panel-surface hover-lift relative overflow-hidden rounded-2xl p-4">
      <div className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 opacity-30" style={{ background: `radial-gradient(closest-side, ${color}, transparent)` }} aria-hidden />
      <div className="font-body mb-2 flex items-center gap-2 text-xs text-[var(--c-muted)]">
        <span style={{ color }}>{icon}</span>
        {label}
      </div>
      <div className="font-display text-3xl font-semibold text-[var(--c-text)]">
        <AnimatedNumber value={value} decimals={decimals} /> <span className="text-sm font-normal text-[var(--c-muted)]">{unit}</span>
      </div>
      {hint !== undefined && <div className="font-body mt-1 text-[11px] text-[var(--c-muted)]">{hint}</div>}
    </div>
  );
}
