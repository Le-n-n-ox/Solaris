'use client';

import { Activity } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type ForecastPoint = { t: number; demand: number; solar: number; persistDemand: number };

type ForecastPanelProps = {
  forecast: ForecastPoint[];
  mae: number | null;
  mape: number | null;
  modelName: string;
};

type TipEntry = { name?: string; value?: number | string; color?: string };
type TipProps = { active?: boolean; payload?: TipEntry[]; label?: number | string };

function ChartTip({ active, payload, label }: TipProps) {
  if (active !== true || payload === undefined || payload.length === 0) return null;
  return (
    <div
      className="font-body rounded-lg px-3 py-2 text-xs tabular-nums"
      style={{ background: '#0d1219', border: '1px solid rgba(255,255,255,0.12)', color: '#eef2f6' }}
    >
      <div className="mb-1 text-[#9aa7b4]">+{label} min sim</div>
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

type ChipProps = { label: string; value: string };

function Chip({ label, value }: ChipProps) {
  return (
    <div
      className="font-body rounded-lg px-3 py-1.5 text-xs tabular-nums"
      style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
    >
      <span className="text-[#9aa7b4]">{label} </span>
      <span className="font-semibold text-[#eef2f6]">{value}</span>
    </div>
  );
}

export function ForecastPanel({ forecast, mae, mape, modelName }: ForecastPanelProps) {
  return (
    <section
      className="rounded-2xl p-4 sm:p-5"
      style={{
        background: 'rgba(13,18,25,0.62)',
        border: '1px solid rgba(255,255,255,0.08)',
        backdropFilter: 'blur(12px)',
      }}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Activity size={18} color="#35d3ff" aria-hidden />
        <h2 className="font-display text-base font-semibold text-[#eef2f6]">AI forecast</h2>
        <span className="font-body rounded border border-[rgba(255,255,255,0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[#9aa7b4] uppercase">
          sim
        </span>
        <span className="font-body ml-auto text-xs text-[#9aa7b4]">{modelName}</span>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <Chip label="MAE" value={mae === null ? '—' : `${mae.toFixed(1)} W`} />
        <Chip label="MAPE" value={mape === null ? '—' : `${mape.toFixed(1)} %`} />
        <Chip label="baseline" value="persistence" />
      </div>

      <div className="font-body mb-2 flex flex-wrap gap-4 text-xs text-[#9aa7b4]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full" style={{ background: '#3ddc84' }} />
          Demand forecast
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-4 rounded-full"
            style={{ background: 'repeating-linear-gradient(90deg,#9aa7b4 0 4px,transparent 4px 7px)' }}
          />
          Persistence
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full" style={{ background: '#f5b301' }} />
          Solar forecast
        </span>
      </div>

      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={forecast} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis
              dataKey="t"
              tick={{ fill: '#9aa7b4', fontSize: 11 }}
              axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
              tickLine={false}
              tickFormatter={(v: number) => `+${v}m`}
            />
            <YAxis
              tick={{ fill: '#9aa7b4', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `${v >= 1000 ? `${v / 1000}k` : v}`}
            />
            <Tooltip content={<ChartTip />} />
            <Line type="monotone" dataKey="demand" name="Demand" stroke="#3ddc84" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line
              type="monotone"
              dataKey="persistDemand"
              name="Persistence"
              stroke="#9aa7b4"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              dot={false}
              isAnimationActive={false}
            />
            <Line type="monotone" dataKey="solar" name="Solar" stroke="#f5b301" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="font-body mt-2 text-[11px] text-[#9aa7b4]">
        60 min ahead, simulated profiles. Error metrics vs persistence baseline.
      </p>
    </section>
  );
}
