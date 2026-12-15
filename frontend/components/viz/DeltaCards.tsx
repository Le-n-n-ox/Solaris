import { memo } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { MetricSet } from '@/lib/sim/types';

type Def = { label: string; get: (m: MetricSet) => number; unit: string; digits: number; higherBetter: boolean };
const DEFS: Def[] = [
  { label: 'EV charge from solar', get: (m) => m.evSolarSharePct, unit: '%', digits: 0, higherBetter: true },
  { label: 'Daytime solar used', get: (m) => m.daytimeSharePct, unit: '%', digits: 0, higherBetter: true },
  { label: 'Solar curtailed', get: (m) => m.curtailedKwh, unit: ' kWh', digits: 2, higherBetter: false },
  { label: 'Peak ÷ average', get: (m) => m.peakAvgRatio, unit: '×', digits: 2, higherBetter: false },
  { label: 'Deepest discharge', get: (m) => m.maxDodPct, unit: '%', digits: 0, higherBetter: false },
  { label: 'Critical load unserved', get: (m) => m.unservedCriticalKwh, unit: ' kWh', digits: 2, higherBetter: false },
];

/** Metric-by-metric scoreboard, honest about ties: metrics that don't improve show as such. */
export const DeltaCards = memo(function DeltaCards({ solaris, baseline }: { solaris: MetricSet; baseline: MetricSet }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {DEFS.map((d, i) => {
        const s = d.get(solaris);
        const b = d.get(baseline);
        const diff = s - b;
        const same = Math.abs(diff) < 0.5 * Math.pow(10, -d.digits);
        const better = d.higherBetter ? diff > 0 : diff < 0;
        const color = same ? 'var(--c-muted)' : better ? '#3ddc84' : '#ff5d5d';
        const Icon = same ? Minus : diff > 0 ? ArrowUpRight : ArrowDownRight;
        const top = Math.max(s, b, 1e-6);
        return (
          <div key={d.label} className="reveal rounded-2xl border border-[rgb(var(--accent-rgb)/0.12)] bg-[rgb(var(--fg-rgb)/0.025)] p-3.5" style={{ ['--i' as string]: i }}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--c-muted)]">{d.label}</span>
              <span className="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ color, background: same ? 'rgb(var(--fg-rgb) / 0.06)' : `${color}22` }}>
                <Icon size={12} aria-hidden /> {same ? 'same' : better ? 'better' : 'worse'}
              </span>
            </div>
            <div className="font-display text-xl font-semibold tabular-nums text-[var(--c-text)]">
              {s.toFixed(d.digits)}
              <span className="text-xs font-normal text-[var(--c-muted)]">{d.unit}</span>
              <span className="ml-2 text-xs font-normal text-[var(--c-muted)]">vs {b.toFixed(d.digits)}{d.unit}</span>
            </div>
            {([
              ['Solaris', s, 'linear-gradient(90deg, var(--c-accent2), var(--c-accent))'],
              ['Unmanaged', b, 'rgb(var(--fg-rgb) / 0.3)'],
            ] as const).map(([n, v, bg], j) => (
              <div key={n} className="mt-1.5 flex items-center gap-2">
                <span className="w-[58px] shrink-0 text-[9px] tracking-wide text-[var(--c-muted)] uppercase">{n}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[rgb(var(--fg-rgb)/0.07)]">
                  <div className="grow-bar h-full rounded-full" style={{ width: `${Math.max(2, (v / top) * 100)}%`, background: bg, ['--i' as string]: i + j }} />
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
});
