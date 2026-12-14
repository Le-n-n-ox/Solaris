'use client';

import { useState } from 'react';
import { Scale } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MetricSet } from './types';

type PeakPoint = { t: string; solaris: number; baseline: number };

type BaselinePanelProps = {
  solaris: MetricSet;
  baseline: MetricSet;
  peak: PeakPoint[];
};

type MetricDef = {
  key: keyof MetricSet;
  label: string;
  unit: string;
  decimals: number;
  higherBetter: boolean;
};

const METRICS: MetricDef[] = [
  { key: 'daytimeSharePct', label: 'Daytime load share', unit: '%', decimals: 1, higherBetter: true },
  { key: 'curtailedKwh', label: 'Curtailed solar', unit: 'kWh', decimals: 2, higherBetter: false },
  { key: 'peakAvgRatio', label: 'Peak-to-average ratio', unit: '×', decimals: 2, higherBetter: false },
  { key: 'maxDodPct', label: 'Battery max depth of discharge', unit: '%', decimals: 0, higherBetter: false },
  { key: 'evSolarSharePct', label: 'Solar share of EV charging', unit: '%', decimals: 0, higherBetter: true },
  { key: 'unservedCriticalKwh', label: 'Unserved critical energy', unit: 'kWh', decimals: 2, higherBetter: false },
];

type TipEntry = { name?: string; value?: number | string; color?: string };
type TipProps = { active?: boolean; payload?: TipEntry[]; label?: number | string };

function ChartTip({ active, payload, label }: TipProps) {
  if (active !== true || payload === undefined || payload.length === 0) return null;
  return (
    <div
      className="font-body rounded-lg px-3 py-2 text-xs tabular-nums"
      style={{ background: '#0d1219', border: '1px solid rgba(255,255,255,0.12)', color: '#eef2f6' }}
    >
      <div className="mb-1 text-[#9aa7b4]">{label} sim</div>
      {payload.map((p) => (
        <div key={p.name ?? 'v'} className="flex items-center gap-2">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: p.color ?? '#ffffff' }}
          />
          <span className="text-[#9aa7b4]">{p.name}</span>
          <span className="ml-auto pl-3">{p.value} W</span>
        </div>
      ))}
    </div>
  );
}

export function BaselinePanel({ solaris, baseline, peak }: BaselinePanelProps) {
  const [showBaseline, setShowBaseline] = useState(true);

  return (
    <section
      className="rounded-2xl p-4 sm:p-5"
      style={{
        background: 'rgba(13,18,25,0.78)',
        border: '1px solid rgba(255,255,255,0.08)',
        backdropFilter: 'blur(12px)',
      }}
    >
      <div className="mb-4 flex items-center gap-2">
        <Scale size={18} color="#3ddc84" aria-hidden />
        <h2 className="font-display text-base font-semibold text-[#eef2f6]">Baseline vs Solaris</h2>
        <span className="font-body rounded border border-[rgba(255,255,255,0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[#9aa7b4] uppercase">
          sim
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="font-body w-full min-w-[420px] text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-[#9aa7b4]">
              <th className="pb-2 pr-3 font-normal">Metric</th>
              <th className="pb-2 pr-3 text-right font-semibold text-[#3ddc84]">Solaris</th>
              <th className="pb-2 text-right font-normal">Baseline</th>
            </tr>
          </thead>
          <tbody>
            {METRICS.map((m) => {
              const s = solaris[m.key];
              const b = baseline[m.key];
              const solarisWins =
                s === b ? null : m.higherBetter ? s > b : s < b;
              return (
                <tr key={m.key} className="border-t border-[rgba(255,255,255,0.06)]">
                  <td className="py-2 pr-3 text-[#eef2f6]">{m.label}</td>
                  <td
                    className="py-2 pr-3 text-right font-semibold"
                    style={{ color: solarisWins === false ? '#eef2f6' : '#3ddc84' }}
                  >
                    {s.toFixed(m.decimals)} {m.unit}
                  </td>
                  <td className="py-2 text-right text-[#9aa7b4]">
                    {b.toFixed(m.decimals)} {m.unit}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="font-body text-xs text-[#9aa7b4]">Evening peak: unmanaged EV deepens it</div>
        <button
          type="button"
          onClick={() => setShowBaseline((v) => !v)}
          aria-pressed={showBaseline}
          className="font-body ml-auto rounded-full px-3 py-1 text-xs font-semibold transition-colors"
          style={{
            background: showBaseline ? 'rgba(255,93,93,0.15)' : 'rgba(255,255,255,0.05)',
            color: showBaseline ? '#ff5d5d' : '#9aa7b4',
            border: `1px solid ${showBaseline ? 'rgba(255,93,93,0.4)' : 'rgba(255,255,255,0.12)'}`,
            cursor: 'pointer',
          }}
        >
          {showBaseline ? 'Hide unmanaged EV' : 'Show unmanaged EV'}
        </button>
      </div>

      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={peak} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis
              dataKey="t"
              tick={{ fill: '#9aa7b4', fontSize: 11 }}
              axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: '#9aa7b4', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `${v >= 1000 ? `${v / 1000}k` : v}`}
            />
            <Tooltip content={<ChartTip />} />
            <Line type="monotone" dataKey="solaris" name="Solaris" stroke="#3ddc84" strokeWidth={2} dot={false} isAnimationActive={false} />
            {showBaseline && (
              <Line
                type="monotone"
                dataKey="baseline"
                name="Unmanaged EV"
                stroke="#ff5d5d"
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={false}
                isAnimationActive={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="font-body mt-2 text-[11px] text-[#9aa7b4]">
        Both modes run on identical profiles — simulation.
      </p>
    </section>
  );
}
