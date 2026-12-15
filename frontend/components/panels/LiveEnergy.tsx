'use client';

import { BatteryCharging, Sun, Zap } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Allocation, ZoneRequest } from './types';

type HistoryPoint = { t: number; solar: number; load: number };

type LiveEnergyProps = {
  solarW: number;
  soc: number;
  alloc: Allocation;
  req: ZoneRequest;
  history: HistoryPoint[];
  /** Click-to-focus highlight from the 3D scene. */
  highlight?: 'battery' | 'solar' | null;
};

type TipEntry = { name?: string; value?: number | string; color?: string };
type TipProps = { active?: boolean; payload?: TipEntry[]; label?: number | string };

function fmtClock(tHrs: number): string {
  const h = Math.floor(tHrs) % 24;
  const m = Math.floor((tHrs % 1) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function ChartTip({ active, payload, label }: TipProps) {
  if (active !== true || payload === undefined || payload.length === 0) return null;
  return (
    <div className="chart-tooltip font-body px-3 py-2 text-xs tabular-nums">
      <div className="mb-1 text-[var(--c-muted)]">{typeof label === "number" ? fmtClock(label) : label} sim</div>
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

type BarProps = { label: string; display: string; pct: number; color: string };

function Bar({ label, display, pct, color }: BarProps) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div>
      <div className="font-body mb-1 flex items-baseline justify-between text-xs">
        <span className="text-[var(--c-muted)]">{label}</span>
        <span className="text-[var(--c-text)] tabular-nums">{display}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full" style={{ background: 'rgb(var(--fg-rgb) / 0.08)' }}>
        <div
          className="h-full rounded-full transition-all duration-700 ease-out"
          style={{ width: `${clamped}%`, background: color }}
        />
      </div>
    </div>
  );
}

function share(served: number, requested: number): number {
  if (requested <= 0) return 100;
  return (served / requested) * 100;
}

export function LiveEnergy({ solarW, soc, alloc, req, history, highlight }: LiveEnergyProps) {
  const hotSolar = highlight === 'solar';
  const hotBatt = highlight === 'battery';
  const zones = [
    { key: 'clinic', label: 'Clinic', served: alloc.clinic, requested: req.clinic, color: '#ff5d5d' },
    { key: 'homes', label: 'Homes', served: alloc.homes, requested: req.homes, color: '#3ddc84' },
    { key: 'shops', label: 'Shops', served: alloc.shops, requested: req.shops, color: '#35d3ff' },
    { key: 'ev', label: 'EV e-boda', served: alloc.ev, requested: req.ev, color: '#f5b301' },
  ];
  const batt = alloc.dischargeW > 1 ? -alloc.dischargeW : alloc.batteryCharge;
  const battLabel = batt >= 0 ? `charging ${Math.round(batt)} W` : `discharging ${Math.round(-batt)} W`;

  return (
    <section
      className="panel-surface rounded-2xl p-4 sm:p-5"
    >
      <div className="mb-4 flex items-center gap-2">
        <Zap size={18} color="#f5b301" aria-hidden />
        <h2 className="font-display text-base font-semibold text-[var(--c-text)]">Live energy</h2>
        <span className="font-body rounded border border-[rgb(var(--fg-rgb) / 0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[var(--c-muted)] uppercase">
          sim
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div
          className="metric-tile rounded-xl p-3 transition-shadow"
          style={{
            background: hotSolar ? 'rgba(245,179,1,0.10)' : 'rgb(var(--fg-rgb) / 0.03)',
            border: `1px solid ${hotSolar ? 'rgba(245,179,1,0.65)' : 'rgb(var(--fg-rgb) / 0.08)'}`,
            boxShadow: hotSolar ? '0 0 0 1px rgba(245,179,1,0.5), 0 0 18px rgba(245,179,1,0.25)' : 'none',
          }}
        >
          <div className="font-body mb-1 flex items-center gap-2 text-xs text-[var(--c-muted)]">
            <Sun size={14} color="#f5b301" aria-hidden /> Solar now
          </div>
          <div className="font-display text-2xl font-semibold text-[var(--c-text)] tabular-nums">
            {Math.round(solarW).toLocaleString()} <span className="text-sm font-normal text-[var(--c-muted)]">W</span>
          </div>
        </div>
        <div
          className="metric-tile rounded-xl p-3 transition-shadow"
          style={{
            background: hotBatt ? 'rgba(61,220,132,0.10)' : 'rgb(var(--fg-rgb) / 0.03)',
            border: `1px solid ${hotBatt ? 'rgba(61,220,132,0.65)' : 'rgb(var(--fg-rgb) / 0.08)'}`,
            boxShadow: hotBatt ? '0 0 0 1px rgba(61,220,132,0.5), 0 0 18px rgba(61,220,132,0.25)' : 'none',
          }}
        >
          <div className="font-body mb-1 flex items-center gap-2 text-xs text-[var(--c-muted)]">
            <BatteryCharging size={14} color="#3ddc84" aria-hidden /> Battery
          </div>
          <div className="font-display text-2xl font-semibold text-[var(--c-text)] tabular-nums">
            {Math.round(soc)} <span className="text-sm font-normal text-[var(--c-muted)]">% SOC</span>
          </div>
          <div className="font-body mt-0.5 text-xs text-[var(--c-muted)] tabular-nums">{battLabel}</div>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <Bar label="Solar output" display={`${Math.round(solarW).toLocaleString()} W`} pct={share(solarW, 800)} color="#f5b301" />
        <Bar label="Battery state of charge" display={`${Math.round(soc)} %`} pct={soc} color="#3ddc84" />
        {zones.map((z) => (
          <Bar
            key={z.key}
            label={z.label}
            display={`${Math.round(z.served).toLocaleString()} / ${Math.round(z.requested).toLocaleString()} W`}
            pct={share(z.served, z.requested)}
            color={z.color}
          />
        ))}
      </div>

      <div className="mt-4">
        <div className="font-body mb-2 text-xs text-[var(--c-muted)]">24 h solar vs load (simulation)</div>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
              <XAxis
                dataKey="t"
                tick={{ fill: 'var(--c-muted)', fontSize: 11 }}
                axisLine={{ stroke: 'var(--chart-grid)' }}
                tickLine={false}
                tickFormatter={(v: number) => {
                  const h = Math.floor(v) % 24;
                  const m = Math.floor((v % 1) * 60);
                  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
                }}
              />
              <YAxis
                tick={{ fill: 'var(--c-muted)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => `${v >= 1000 ? `${v / 1000}k` : v}`}
              />
              <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgb(var(--fg-rgb) / 0.32)', strokeDasharray: '4 4' }} />
              <Area
                type="monotone"
                dataKey="solar"
                name="Solar"
                stroke="#f5b301"
                strokeWidth={2}
                fill="#f5b301"
                fillOpacity={0.12}
                activeDot={{ r: 4, strokeWidth: 0 }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="load"
                name="Load"
                stroke="#35d3ff"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
