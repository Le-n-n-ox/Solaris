'use client';

import Link from 'next/link';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import type { Allocation, ZoneRequest } from '@/components/panels/types';
import { AnimatedNumber } from './AnimatedNumber';

/** True for the first `ms` after mount: charts draw/rise once, then update without re-animating (4 Hz data). */
function useIntro(ms = 1800): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return on;
}

export function ChartCard({
  href,
  eyebrow,
  title,
  stat,
  children,
}: {
  href: string;
  eyebrow: string;
  title: string;
  stat?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link href={href} className="panel-surface hover-lift group relative flex min-h-[210px] flex-1 flex-col overflow-hidden rounded-3xl p-4">
      <div
        className="pointer-events-none absolute -right-20 -bottom-20 h-56 w-56 opacity-25 transition-opacity duration-500 group-hover:opacity-50"
        style={{ background: 'radial-gradient(closest-side, var(--c-accent), transparent)' }}
        aria-hidden
      />
      <div className="relative mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="eyebrow-lime">{eyebrow}</div>
          <h2 className="font-display mt-0.5 text-sm font-semibold text-[var(--c-text)]">{title}</h2>
        </div>
        <div className="flex items-center gap-2">
          {stat}
          <ArrowUpRight size={15} className="text-[var(--c-muted)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--c-accent)]" aria-hidden />
        </div>
      </div>
      <div className="relative min-h-0 flex-1">{children}</div>
    </Link>
  );
}

const AXIS = { fill: 'var(--c-muted)', fontSize: 10 } as const;

/** Energy page: solar vs load over the day, drawn in from the left. */
export const EnergyMini = memo(function EnergyMini({ history }: { history: { t: number; solar: number; load: number }[] }) {
  const intro = useIntro();
  return (
    <div className="h-full min-h-[140px] w-full" role="img" aria-label="Solar generation versus community load across the day">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={history} margin={{ top: 6, right: 2, bottom: 0, left: -26 }}>
          <defs>
            <linearGradient id="ov-solar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5b301" stopOpacity={0.6} />
              <stop offset="100%" stopColor="#f5b301" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="ov-load" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--c-accent2)" stopOpacity={0.4} />
              <stop offset="100%" stopColor="var(--c-accent2)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="t" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${Math.floor(v) % 24}h`} minTickGap={28} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : `${v}`)} />
          <Area type="monotone" dataKey="solar" stroke="#f5b301" strokeWidth={2} fill="url(#ov-solar)" isAnimationActive={intro} animationDuration={1600} animationEasing="ease-out" />
          <Area type="monotone" dataKey="load" stroke="var(--c-accent2)" strokeWidth={2} fill="url(#ov-load)" isAnimationActive={intro} animationDuration={1900} animationEasing="ease-out" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

/** Community page: served share of each request as bars that rise from the baseline. */
export const CommunityRise = memo(function CommunityRise({ req, alloc }: { req: ZoneRequest; alloc: Allocation }) {
  const rows = [
    { key: 'clinic', label: 'Clinic', color: '#ff5d5d' },
    { key: 'homes', label: 'Homes', color: '#3ddc84' },
    { key: 'shops', label: 'Shops', color: '#35d3ff' },
    { key: 'ev', label: 'E-boda', color: '#f5b301' },
  ] as const;
  return (
    <div className="flex h-full min-h-[140px] items-end justify-around gap-3 pt-2" role="img" aria-label="Share of requested power served to each consumer">
      {rows.map((r, i) => {
        const requested = req[r.key];
        const pct = requested <= 0 ? 100 : Math.max(0, Math.min(100, (alloc[r.key] / requested) * 100));
        return (
          <div key={r.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <span className="font-display text-xs font-semibold text-[var(--c-text)]">
              <AnimatedNumber value={pct} />%
            </span>
            <div className="relative w-full max-w-[44px] flex-1 overflow-hidden rounded-t-xl bg-[rgb(var(--fg-rgb)/0.06)]">
              <div
                className="rise-bar absolute inset-x-0 bottom-0 rounded-t-xl"
                style={{
                  height: `${pct}%`,
                  background: `linear-gradient(to top, ${r.color}55, ${r.color})`,
                  boxShadow: `0 0 18px ${r.color}66`,
                  ['--i' as string]: i,
                }}
              />
            </div>
            <span className="text-[10px] text-[var(--c-muted)]">{r.label}</span>
          </div>
        );
      })}
    </div>
  );
});

/** Insights page: 60-minute demand forecast against the persistence baseline. */
export const ForecastMini = memo(function ForecastMini({ forecast }: { forecast: { t: number; demand: number; solar: number; persistDemand: number }[] }) {
  const intro = useIntro();
  return (
    <div className="h-full min-h-[140px] w-full" role="img" aria-label="Sixty minute demand forecast versus persistence baseline">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={forecast} margin={{ top: 6, right: 2, bottom: 0, left: -26 }}>
          <defs>
            <linearGradient id="ov-fc" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--c-accent)" stopOpacity={0.5} />
              <stop offset="100%" stopColor="var(--c-accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="t" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v: number) => `+${v}m`} minTickGap={22} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} />
          <Area type="monotone" dataKey="solar" stroke="#f5b301" strokeWidth={1.5} fill="none" strokeDasharray="4 4" isAnimationActive={intro} animationDuration={1500} />
          <Area type="monotone" dataKey="demand" stroke="var(--c-accent)" strokeWidth={2.2} fill="url(#ov-fc)" isAnimationActive={intro} animationDuration={1800} animationEasing="ease-out" />
          <Line type="monotone" dataKey="persistDemand" stroke="var(--c-muted)" strokeWidth={1.5} strokeDasharray="2 4" dot={false} isAnimationActive={intro} animationDuration={1500} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

/** Insights page: Solaris vs unmanaged charging on the two headline metrics, bars growing in. */
export const VersusBars = memo(function VersusBars({
  solaris,
  baseline,
}: {
  solaris: { daytimeSharePct: number; evSolarSharePct: number; curtailedKwh: number };
  baseline: { daytimeSharePct: number; evSolarSharePct: number; curtailedKwh: number };
}) {
  const rows = [
    { label: 'EV charge from solar', s: solaris.evSolarSharePct, b: baseline.evSolarSharePct, unit: '%', max: 100 },
    { label: 'Daytime solar used', s: solaris.daytimeSharePct, b: baseline.daytimeSharePct, unit: '%', max: 100 },
  ];
  return (
    <div className="flex h-full min-h-[120px] flex-col justify-center gap-4">
      {rows.map((r, i) => (
        <div key={r.label}>
          <div className="mb-1.5 flex items-baseline justify-between text-[11px]">
            <span className="text-[var(--c-muted)]">{r.label}</span>
            <span className="tabular-nums text-[var(--c-text)]">
              <b className="text-[var(--c-accent)]">{r.s.toFixed(0)}{r.unit}</b> <span className="text-[var(--c-muted)]">vs {r.b.toFixed(0)}{r.unit}</span>
            </span>
          </div>
          {([
            ['Solaris', r.s, 'linear-gradient(90deg, var(--c-accent2), var(--c-accent))'],
            ['Unmanaged', r.b, 'rgb(var(--fg-rgb) / 0.28)'],
          ] as const).map(([name, v, bg], j) => (
            <div key={name} className="mb-1 flex items-center gap-2">
              <span className="w-[62px] shrink-0 text-[9px] tracking-wide text-[var(--c-muted)] uppercase">{name}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[rgb(var(--fg-rgb)/0.07)]">
                <div
                  className="grow-bar h-full rounded-full"
                  style={{ width: `${Math.max(2, Math.min(100, (v / r.max) * 100))}%`, background: bg, ['--i' as string]: i * 2 + j }}
                />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
});
