'use client';

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Allocation, ZoneRequest } from '@/components/panels/types';

/** Requested vs served power per consumer: bars animate as dispatch changes. */
export function ZoneBars({ req, alloc }: { req: ZoneRequest; alloc: Allocation }) {
  const data = [
    { name: 'Clinic', requested: Math.round(req.clinic), served: Math.round(alloc.clinic) },
    { name: 'Homes', requested: Math.round(req.homes), served: Math.round(alloc.homes) },
    { name: 'Shops', requested: Math.round(req.shops), served: Math.round(alloc.shops) },
    { name: 'E-boda', requested: Math.round(req.ev), served: Math.round(alloc.ev) },
  ];
  return (
    <div className="h-64 w-full" role="img" aria-label="Requested versus served power for each community consumer">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barGap={4}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="name" tick={{ fill: 'var(--c-muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--chart-grid)' }} tickLine={false} />
          <YAxis tick={{ fill: 'var(--c-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: 'rgb(var(--fg-rgb) / 0.05)' }}
            contentStyle={{ background: 'rgb(var(--bg-rgb) / 0.97)', border: '1px solid rgb(var(--fg-rgb) / 0.16)', borderRadius: 12, fontSize: 12 }}
            formatter={(v) => `${String(v)} W`}
          />
          <Legend wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} />
          <Bar dataKey="requested" name="Requested" fill="rgb(var(--fg-rgb) / 0.22)" radius={[6, 6, 0, 0]} animationDuration={700} />
          <Bar dataKey="served" name="Served" fill="#3ddc84" radius={[6, 6, 0, 0]} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
