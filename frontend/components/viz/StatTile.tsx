import { memo, type ReactNode } from 'react';
import { AnimatedNumber } from './AnimatedNumber';
import { Sparkline } from './Sparkline';

/** KPI tile: count-up number, optional unit/hint and a sparkline of its recent trend. */
export const StatTile = memo(function StatTile({
  icon,
  label,
  value,
  unit,
  color,
  decimals = 0,
  hint,
  trend,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  unit: string;
  color: string;
  decimals?: number;
  hint?: ReactNode;
  trend?: number[];
}) {
  return (
    <div className="panel-surface hover-lift relative h-full overflow-hidden rounded-2xl p-4">
      <div
        className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 opacity-30"
        style={{ background: `radial-gradient(closest-side, ${color}, transparent)` }}
        aria-hidden
      />
      <div className="relative mb-1.5 flex items-center gap-2 text-xs text-[var(--c-muted)]">
        <span style={{ color }}>{icon}</span>
        {label}
      </div>
      <div className="font-display relative text-3xl font-semibold text-[var(--c-text)]">
        <AnimatedNumber value={value} decimals={decimals} /> <span className="text-sm font-normal text-[var(--c-muted)]">{unit}</span>
      </div>
      {hint !== undefined && <div className="relative mt-0.5 text-[11px] text-[var(--c-muted)]">{hint}</div>}
      {trend !== undefined && trend.length > 1 && (
        <div className="relative mt-2">
          <Sparkline data={trend} color={color} />
        </div>
      )}
    </div>
  );
});
