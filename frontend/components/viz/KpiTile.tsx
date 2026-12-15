import type { ReactNode } from 'react';
import { AnimatedNumber } from './AnimatedNumber';

type Props = { icon: ReactNode; label: string; value: number; unit: string; color: string; decimals?: number; hint?: string };

export function KpiTile({ icon, label, value, unit, color, decimals = 0, hint }: Props) {
  return (
    <div className="panel-surface hover-lift relative overflow-hidden rounded-2xl p-4">
      <div className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-25 blur-2xl" style={{ background: color }} aria-hidden />
      <div className="font-body mb-2 flex items-center gap-2 text-xs text-[#8fa597]">
        <span style={{ color }}>{icon}</span>
        {label}
      </div>
      <div className="font-display text-3xl font-semibold text-[#e9f3e4]">
        <AnimatedNumber value={value} decimals={decimals} /> <span className="text-sm font-normal text-[#8fa597]">{unit}</span>
      </div>
      {hint !== undefined && <div className="font-body mt-1 text-[11px] text-[#8fa597]">{hint}</div>}
    </div>
  );
}
