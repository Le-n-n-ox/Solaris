'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  RadialBar,
  RadialBarChart,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrailPoint } from '@/components/SimTrail';
import type { MetricSet } from '@/lib/sim/types';

export const ZONE_COLORS = { clinic: '#ff5d5d', homes: '#3ddc84', shops: '#35d3ff', ev: '#f5b301' } as const;
const AXIS = { fill: 'var(--c-muted)', fontSize: 11 } as const;
const GRID = 'var(--chart-grid)';

export const clock = (h: number): string => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

/** Draw/rise once on first mount, then update silently (the sim pushes data continuously). */
function useIntro(ms = 2000): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return on;
}

type TipEntry = { name?: string; value?: number | string; color?: string };
function Tip({ active, payload, label, unit = 'W', head }: { active?: boolean; payload?: TipEntry[]; label?: number | string; unit?: string; head?: (l: number | string | undefined) => string }) {
  if (active !== true || payload === undefined || payload.length === 0) return null;
  return (
    <div className="chart-tooltip font-body px-3 py-2 text-xs tabular-nums">
      <div className="mb-1 text-[var(--c-muted)]">{head ? head(label) : typeof label === 'number' ? clock(label) : label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-[var(--c-muted)]">{p.name}</span>
          <span className="ml-auto pl-3 text-[var(--c-text)]">
            {typeof p.value === 'number' ? Math.round(p.value) : p.value} {unit}
          </span>
        </div>
      ))}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="flex h-full min-h-[200px] items-center justify-center text-xs text-[var(--c-muted)]">{text}</div>;
}

/** Stacked area: who received power over time (built from the rolling trail). */
export const ServedStack = memo(function ServedStack({ trail, height = 260 }: { trail: TrailPoint[]; height?: number }) {
  const intro = useIntro();
  if (trail.length < 3) return <Empty text="Collecting live samples…" />;
  return (
    <div style={{ height }} role="img" aria-label="Power served to each consumer over time">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={trail} margin={{ top: 6, right: 4, bottom: 0, left: -14 }}>
          <defs>
            {(Object.entries(ZONE_COLORS) as [string, string][]).map(([k, c]) => (
              <linearGradient key={k} id={`ss-${k}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={c} stopOpacity={0.85} />
                <stop offset="100%" stopColor={c} stopOpacity={0.25} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="h" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={clock} minTickGap={36} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip />} cursor={{ stroke: 'rgb(var(--fg-rgb) / 0.3)', strokeDasharray: '4 4' }} />
          <Legend wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} iconType="circle" />
          {(['clinic', 'homes', 'shops', 'ev'] as const).map((k) => (
            <Area key={k} type="monotone" stackId="1" dataKey={k} name={k === 'ev' ? 'E-boda' : k[0].toUpperCase() + k.slice(1)} stroke={ZONE_COLORS[k]} strokeWidth={1.5} fill={`url(#ss-${k})`} isAnimationActive={intro} animationDuration={1400} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

/** Solar generation (area) against battery state of charge (line, right axis). */
export const SolarSoc = memo(function SolarSoc({ trail, height = 260 }: { trail: TrailPoint[]; height?: number }) {
  const intro = useIntro();
  if (trail.length < 3) return <Empty text="Collecting live samples…" />;
  return (
    <div style={{ height }} role="img" aria-label="Solar output and battery state of charge over time">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={trail} margin={{ top: 6, right: -6, bottom: 0, left: -14 }}>
          <defs>
            <linearGradient id="sc-solar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5b301" stopOpacity={0.65} />
              <stop offset="100%" stopColor="#f5b301" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="h" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={clock} minTickGap={36} />
          <YAxis yAxisId="w" tick={AXIS} tickLine={false} axisLine={false} />
          <YAxis yAxisId="p" orientation="right" domain={[0, 100]} tick={AXIS} tickLine={false} axisLine={false} unit="%" />
          <Tooltip content={<Tip unit="" />} cursor={{ stroke: 'rgb(var(--fg-rgb) / 0.3)', strokeDasharray: '4 4' }} />
          <Legend wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} iconType="circle" />
          <Area yAxisId="w" type="monotone" dataKey="solar" name="Solar W" stroke="#f5b301" strokeWidth={2} fill="url(#sc-solar)" isAnimationActive={intro} animationDuration={1400} />
          <Line yAxisId="p" type="monotone" dataKey="soc" name="Battery %" stroke="#3ddc84" strokeWidth={2.4} dot={false} isAnimationActive={intro} animationDuration={1600} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
});

/** Whole-day solar vs load with a live "now" marker. */
export const DayChart = memo(function DayChart({ history, nowH, height = 280 }: { history: { t: number; solar: number; load: number }[]; nowH: number; height?: number }) {
  const intro = useIntro();
  return (
    <div style={{ height }} role="img" aria-label="Solar generation versus community load over the 24 hour day">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={history} margin={{ top: 10, right: 8, bottom: 0, left: -14 }}>
          <defs>
            <linearGradient id="dc-solar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5b301" stopOpacity={0.6} />
              <stop offset="100%" stopColor="#f5b301" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="dc-load" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--c-accent2)" stopOpacity={0.45} />
              <stop offset="100%" stopColor="var(--c-accent2)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="t" type="number" domain={[0, 24]} ticks={[0, 4, 8, 12, 16, 20, 24]} tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${v}h`} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip />} cursor={{ stroke: 'rgb(var(--fg-rgb) / 0.3)', strokeDasharray: '4 4' }} />
          <Legend wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} iconType="circle" />
          <ReferenceLine x={nowH} stroke="var(--c-accent)" strokeDasharray="4 4" label={{ value: 'now', fill: 'var(--c-accent)', fontSize: 10, position: 'insideTopRight' }} />
          <Area type="monotone" dataKey="solar" name="Solar" stroke="#f5b301" strokeWidth={2} fill="url(#dc-solar)" isAnimationActive={intro} animationDuration={1500} />
          <Area type="monotone" dataKey="load" name="Load" stroke="var(--c-accent2)" strokeWidth={2} fill="url(#dc-load)" isAnimationActive={intro} animationDuration={1800} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

type Served = { clinic: number; homes: number; shops: number; ev: number };
const pctOf = (a: number, r: number): number => (r <= 0 ? 100 : Math.max(0, Math.min(100, (a / r) * 100)));

/** Concentric rings: served % of each request. */
export const RadialZones = memo(function RadialZones({ req, alloc }: { req: Served; alloc: Served }) {
  const intro = useIntro();
  const data = (['ev', 'shops', 'homes', 'clinic'] as const).map((k) => ({
    name: k === 'ev' ? 'E-boda' : k[0].toUpperCase() + k.slice(1),
    v: Math.round(pctOf(alloc[k], req[k])),
    fill: ZONE_COLORS[k],
  }));
  return (
    <div className="relative h-[260px]" role="img" aria-label="Percent of requested power served to each consumer">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart data={data} innerRadius="28%" outerRadius="100%" startAngle={90} endAngle={-270} barSize={13}>
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar dataKey="v" background={{ fill: 'rgb(var(--fg-rgb) / 0.06)' }} cornerRadius={8} isAnimationActive={intro} animationDuration={1500} />
          <Tooltip content={<Tip unit="%" head={() => 'Served of requested'} />} />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-semibold text-[var(--c-text)]">{Math.round((data.reduce((a, d) => a + d.v, 0) / data.length) || 0)}%</span>
        <span className="text-[10px] tracking-wider text-[var(--c-muted)] uppercase">avg served</span>
      </div>
    </div>
  );
});

/** Donut: share of total delivered power by consumer, total in the middle. */
export const ShareDonut = memo(function ShareDonut({ alloc }: { alloc: Served }) {
  const intro = useIntro();
  const total = alloc.clinic + alloc.homes + alloc.shops + alloc.ev;
  const data = (['clinic', 'homes', 'shops', 'ev'] as const).map((k) => ({ name: k === 'ev' ? 'E-boda' : k[0].toUpperCase() + k.slice(1), value: Math.max(0.001, alloc[k]), fill: ZONE_COLORS[k] }));
  return (
    <div className="relative h-[260px]" role="img" aria-label="Share of delivered power by consumer">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" innerRadius="58%" outerRadius="92%" paddingAngle={3} cornerRadius={6} stroke="none" isAnimationActive={intro} animationDuration={1300}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.fill} />
            ))}
          </Pie>
          <Tooltip content={<Tip head={() => 'Delivered'} />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-semibold text-[var(--c-text)] tabular-nums">{Math.round(total)}</span>
        <span className="text-[10px] tracking-wider text-[var(--c-muted)] uppercase">watts delivered</span>
      </div>
    </div>
  );
});

type FC = { t: number; demand: number; solar: number; persistDemand: number };
/** 60-minute forecast vs persistence baseline, with the gap between them shaded. */
export const ForecastBig = memo(function ForecastBig({ forecast, height = 280 }: { forecast: FC[]; height?: number }) {
  const intro = useIntro();
  return (
    <div style={{ height }} role="img" aria-label="Sixty minute demand and solar forecast versus persistence baseline">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={forecast} margin={{ top: 10, right: 8, bottom: 0, left: -14 }}>
          <defs>
            <linearGradient id="fb-demand" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--c-accent)" stopOpacity={0.5} />
              <stop offset="100%" stopColor="var(--c-accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="t" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v: number) => `+${v}m`} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip head={(l) => `+${l} min ahead`} />} cursor={{ stroke: 'rgb(var(--fg-rgb) / 0.3)', strokeDasharray: '4 4' }} />
          <Legend wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} iconType="plainline" />
          <Area type="monotone" dataKey="demand" name="Demand forecast" stroke="var(--c-accent)" strokeWidth={2.4} fill="url(#fb-demand)" isAnimationActive={intro} animationDuration={1700} />
          <Line type="monotone" dataKey="solar" name="Solar forecast" stroke="#f5b301" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={intro} animationDuration={1700} />
          <Line type="monotone" dataKey="persistDemand" name="Persistence baseline" stroke="var(--c-muted)" strokeWidth={1.6} strokeDasharray="2 4" dot={false} isAnimationActive={intro} animationDuration={1700} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
});

type Score = { axis: string; solaris: number; baseline: number };
const clamp = (v: number): number => Math.max(0, Math.min(100, v));
/** Normalise metrics to 0–100 "higher is better" so Solaris vs unmanaged can share a radar. */
export function scoreMetrics(s: MetricSet, b: MetricSet): Score[] {
  // Lower-is-better metrics: score = best value / this value (the best option scores 100).
  const lowerBetter = (v: number, other: number): number => (v <= 1e-6 ? 100 : clamp((100 * Math.min(v, other)) / v));
  const cs = lowerBetter(s.curtailedKwh, b.curtailedKwh);
  const cb = lowerBetter(b.curtailedKwh, s.curtailedKwh);
  return [
    { axis: 'EV on solar', solaris: clamp(s.evSolarSharePct), baseline: clamp(b.evSolarSharePct) },
    { axis: 'Daytime solar used', solaris: clamp(s.daytimeSharePct), baseline: clamp(b.daytimeSharePct) },
    { axis: 'Low curtailment', solaris: cs, baseline: cb },
    { axis: 'Flat peak', solaris: clamp(100 / Math.max(1, s.peakAvgRatio)), baseline: clamp(100 / Math.max(1, b.peakAvgRatio)) },
    { axis: 'Battery health', solaris: clamp(100 - s.maxDodPct), baseline: clamp(100 - b.maxDodPct) },
    { axis: 'Critical served', solaris: clamp(100 - s.unservedCriticalKwh * 100), baseline: clamp(100 - b.unservedCriticalKwh * 100) },
  ];
}

export const RadarCompare = memo(function RadarCompare({ solaris, baseline }: { solaris: MetricSet; baseline: MetricSet }) {
  const intro = useIntro();
  const data = useMemo(() => scoreMetrics(solaris, baseline), [solaris, baseline]);
  return (
    <div className="h-[300px]" role="img" aria-label="Radar comparison of Solaris against unmanaged charging">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke={GRID} />
          <PolarAngleAxis dataKey="axis" tick={{ fill: 'var(--c-muted)', fontSize: 11 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Radar name="Unmanaged" dataKey="baseline" stroke="#9aa3ad" strokeWidth={1.8} strokeDasharray="4 3" fill="#9aa3ad" fillOpacity={0.14} isAnimationActive={intro} animationDuration={1300} />
          <Radar name="Solaris" dataKey="solaris" stroke="var(--c-accent)" strokeWidth={2.4} fill="var(--c-accent)" fillOpacity={0.3} isAnimationActive={intro} animationDuration={1700} />
          <Legend wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} iconType="circle" />
          <Tooltip content={<Tip unit="/100" head={() => 'Score'} />} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
});
