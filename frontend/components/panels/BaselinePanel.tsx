'use client';

import { useMemo, useState } from 'react';
import { Scale } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  FLEET_MAX_BIKES,
  runComparisonWithFleet,
  type FleetDayPoint,
} from '../../lib/sim/engine';
import type { MetricSet } from './types';

const SOLAR_COLOR = '#f5b301';
const COMMUNITY_COLOR = '#35d3ff';
const SOLARIS_COLOR = '#3ddc84';
const UNMANAGED_COLOR = '#ff5d5d';
const MUTED = 'var(--c-muted)';

type MetricDef = {
  key: keyof MetricSet;
  label: string;
  unit: string;
  decimals: number;
  higherBetter: boolean;
};

const METRICS: MetricDef[] = [
  { key: 'daytimeSharePct', label: 'Daytime load share (served)', unit: '%', decimals: 1, higherBetter: true },
  { key: 'curtailedKwh', label: 'Curtailed solar', unit: 'kWh', decimals: 2, higherBetter: false },
  { key: 'peakAvgRatio', label: 'Peak-to-average ratio (demand)', unit: '×', decimals: 2, higherBetter: false },
  { key: 'maxDodPct', label: 'Battery max depth of discharge', unit: '%', decimals: 0, higherBetter: false },
  { key: 'evSolarSharePct', label: 'Solar share of EV charging', unit: '%', decimals: 0, higherBetter: true },
  { key: 'unservedCriticalKwh', label: 'Unserved critical energy', unit: 'kWh', decimals: 2, higherBetter: false },
];

type Verdict = 'better' | 'worse' | 'tie';

function deltaFor(s: number, b: number, unit: string, higherBetter: boolean): { text: string; verdict: Verdict } {
  if (Math.abs(s - b) <= 1e-9 * Math.max(1, Math.abs(b))) return { text: '—', verdict: 'tie' };
  const verdict: Verdict = higherBetter ? (s > b ? 'better' : 'worse') : s < b ? 'better' : 'worse';
  if (Math.abs(b) < 1e-9) {
    const sign = s > b ? '+' : '−';
    return { text: `${sign}${Math.abs(s - b).toFixed(2)} ${unit}`, verdict };
  }
  const pct = ((s - b) / Math.abs(b)) * 100;
  const sign = pct > 0 ? '+' : '−';
  return { text: `${sign}${Math.abs(pct).toFixed(0)}%`, verdict };
}

const VERDICT_STYLE: Record<Verdict, { color: string; border: string; background: string }> = {
  better: { color: SOLARIS_COLOR, border: 'rgba(61,220,132,0.4)', background: 'rgba(61,220,132,0.10)' },
  worse: { color: UNMANAGED_COLOR, border: 'rgba(255,93,93,0.4)', background: 'rgba(255,93,93,0.10)' },
  tie: { color: MUTED, border: 'rgb(var(--fg-rgb) / 0.12)', background: 'rgb(var(--fg-rgb) / 0.04)' },
};

type TipEntry = { name?: string; value?: number | string; color?: string };
type TipProps = { active?: boolean; payload?: TipEntry[]; label?: number | string };

function ChartTip({ active, payload, label }: TipProps) {
  if (active !== true || payload === undefined || payload.length === 0) return null;
  return (
    <div className="chart-tooltip font-body px-3 py-2 text-xs tabular-nums">
      <div className="mb-1 text-[var(--c-muted)]">{label} sim</div>
      {payload.map((p) => (
        <div key={p.name ?? 'v'} className="flex items-center gap-2">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: p.color ?? '#ffffff' }}
          />
          <span className="text-[var(--c-muted)]">{p.name}</span>
          <span className="ml-auto pl-3">{p.value} W</span>
        </div>
      ))}
    </div>
  );
}

function DayChart({ title, accent, data }: { title: string; accent: string; data: FleetDayPoint[] }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-2">
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: accent }} />
        <h3 className="font-display text-sm font-semibold text-[var(--c-text)]">{title}</h3>
        <span className="font-body rounded border border-[rgb(var(--fg-rgb) / 0.12)] px-1 py-px text-[10px] tracking-wider text-[var(--c-muted)] uppercase">
          sim
        </span>
      </div>
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="t"
              interval={3}
              tick={{ fill: MUTED, fontSize: 10 }}
              axisLine={{ stroke: 'var(--chart-grid)' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: MUTED, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `${v >= 1000 ? `${v / 1000}k` : v}`}
            />
            <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgb(var(--fg-rgb) / 0.32)', strokeDasharray: '4 4' }} />
            <Area
              type="monotone"
              dataKey="solar"
              name="Solar"
              stroke={SOLAR_COLOR}
              fill={SOLAR_COLOR}
              fillOpacity={0.22}
              strokeWidth={1.5}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="community"
              name="Community"
              stroke={COMMUNITY_COLOR}
              strokeWidth={1.5}
              dot={false}
              activeDot={{ r: 3, strokeWidth: 0 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="total"
              name="Load + EV"
              stroke={accent}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="font-body mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--c-muted)]">
        <span><span style={{ color: SOLAR_COLOR }}>▮</span> Solar</span>
        <span><span style={{ color: COMMUNITY_COLOR }}>─</span> Community</span>
        <span><span style={{ color: accent }}>─</span> Load + EV</span>
      </div>
    </div>
  );
}

export function BaselinePanel() {
  const [bikes, setBikes] = useState(6);
  const [cloudy, setCloudy] = useState(false);
  const result = useMemo(() => runComparisonWithFleet({ bikes, cloudy }), [bikes, cloudy]);
  const { solaris, baseline, assumptions: a } = result;

  return (
    <section
      className="panel-surface rounded-2xl p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center gap-2">
        <Scale size={18} color={SOLARIS_COLOR} aria-hidden />
        <h2 className="font-display text-base font-semibold text-[var(--c-text)]">Baseline vs Solaris</h2>
        <span className="font-body rounded border border-[rgb(var(--fg-rgb) / 0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[var(--c-muted)] uppercase">
          sim
        </span>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="font-body flex min-w-[220px] flex-1 items-center gap-3 text-sm text-[var(--c-text)]">
          <span className="whitespace-nowrap">
            E-bodas <span className="font-semibold tabular-nums" style={{ color: SOLARIS_COLOR }}>{bikes}</span>
          </span>
          <input
            type="range"
            min={1}
            max={FLEET_MAX_BIKES}
            step={1}
            value={bikes}
            onChange={(e) => setBikes(Number(e.target.value))}
            aria-label="Number of e-bodas at the stage"
            className="w-full"
            style={{ accentColor: SOLARIS_COLOR }}
          />
          <span className="font-body text-xs whitespace-nowrap text-[var(--c-muted)] tabular-nums">1–10</span>
        </label>
        <button
          type="button"
          onClick={() => setCloudy((v) => !v)}
          aria-pressed={cloudy}
          className="font-body rounded-full px-3 py-1 text-xs font-semibold transition-colors"
          style={{
            background: cloudy ? 'rgba(53,211,255,0.15)' : 'rgb(var(--fg-rgb) / 0.05)',
            color: cloudy ? COMMUNITY_COLOR : MUTED,
            border: `1px solid ${cloudy ? 'rgba(53,211,255,0.4)' : 'rgb(var(--fg-rgb) / 0.12)'}`,
            cursor: 'pointer',
          }}
        >
          {cloudy ? '☁ Overcast day ×0.25' : '☀ Sunny day'}
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <DayChart title="Unmanaged" accent={UNMANAGED_COLOR} data={result.unmanagedDay} />
        <DayChart title="Solaris" accent={SOLARIS_COLOR} data={result.managedDay} />
      </div>
      <p className="font-body mt-1 text-[11px] text-[var(--c-muted)]">
        Doc Figure 1 come to life (sim): unmanaged bikes charge on evening arrival and deepen the peak;
        Solaris moves flexible charging into the midday surplus. Lines show requested demand.
      </p>

      <div className="mt-4 overflow-x-auto rounded-xl border border-[rgb(var(--fg-rgb)/0.1)]">
        <table className="font-body w-full min-w-[520px] text-sm tabular-nums">
          <thead>
            <tr className="border-b border-[rgb(var(--fg-rgb)/0.1)] bg-[rgb(var(--fg-rgb)/0.035)] text-left text-xs text-[var(--c-muted)]">
              <th scope="col" className="sticky left-0 bg-[#101720] px-3 py-2.5 font-normal">Metric (sim)</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold" style={{ color: SOLARIS_COLOR }}>Solaris</th>
              <th scope="col" className="px-3 py-2.5 text-right font-normal">Baseline</th>
              <th scope="col" className="px-3 py-2.5 text-right font-normal">Δ vs unmanaged</th>
            </tr>
          </thead>
          <tbody>
            {METRICS.map((m) => {
              const s = solaris[m.key];
              const b = baseline[m.key];
              const d = deltaFor(s, b, m.unit, m.higherBetter);
              const st = VERDICT_STYLE[d.verdict];
              return (
                <tr key={m.key} className="group border-t border-[rgb(var(--fg-rgb)/0.06)] transition-colors hover:bg-[rgb(var(--fg-rgb)/0.035)]">
                  <th scope="row" className="sticky left-0 bg-[#0c121a] px-3 py-2.5 text-left font-medium text-[var(--c-text)] group-hover:bg-[#121a24]">{m.label}</th>
                  <td className="px-3 py-2.5 text-right font-semibold" style={{ color: st.color }}>
                    {s.toFixed(m.decimals)} {m.unit}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[var(--c-muted)]">
                    {b.toFixed(m.decimals)} {m.unit}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      key={`${m.key}-${d.text}-${bikes}-${cloudy}`}
                      className="delta-pop font-body inline-block rounded-full px-2 py-0.5 text-xs font-semibold"
                      style={{ color: st.color, border: `1px solid ${st.border}`, background: st.background }}
                    >
                      {d.text}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        className="font-body mt-4 rounded-xl p-3 text-xs leading-relaxed text-[var(--c-muted)]"
        style={{ background: 'rgb(var(--fg-rgb) / 0.03)', border: '1px solid rgb(var(--fg-rgb) / 0.08)' }}
      >
        <div className="mb-1 font-semibold tracking-wider uppercase">Assumptions (sim)</div>
        <ul className="list-disc space-y-0.5 pl-5">
          <li>Fleet: {a.bikes} e-bodas × {a.kwhPerBike.toFixed(1)} kWh top-up each, {a.chargerW} W charger</li>
          <li>Arrivals: 1 bike midday 12:00; evening {a.eveningWindow} staggered</li>
          <li>Unmanaged: all {a.eveningBikesUnmanaged} evening bikes charge at full power on arrival</li>
          <li>Solaris: {a.flexShifted} flexible {a.flexShifted === 1 ? 'session moves' : 'sessions move'} to the {a.middayWindow} surplus window; evening charging throttled (§3.5); 20% battery reserve protected</li>
          <li>Battery {a.batteryKwh.toFixed(1)} kWh from {a.startSocPct}% SoC, 400 W power limit · Solar {a.solarKwp.toFixed(1)} kWp{a.cloudy ? ' · overcast ×0.25 all day' : ''}</li>
          <li>Community: clinic 100 W + homes + shops profiles, no demand spike · 1-minute step, 24 h</li>
        </ul>
        <p className="mt-1.5">
          Identical solar, community load, hardware and per-bike energy need in both modes — only EV
          timing and dispatch differ. Metrics that do not improve are shown as-is. All simulation.
        </p>
      </div>
    </section>
  );
}
