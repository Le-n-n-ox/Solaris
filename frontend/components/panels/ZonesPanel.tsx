'use client';

import { Hospital, House, Store } from 'lucide-react';
import type { Allocation, ZoneRequest } from './types';

type ZonesPanelProps = {
  req: ZoneRequest;
  alloc: Allocation;
  /** Click-to-focus highlight from the 3D scene. */
  highlight?: 'clinic' | 'homes' | 'shops' | null;
};

type ZoneDef = {
  key: 'clinic' | 'homes' | 'shops';
  label: string;
  priority: number;
  color: string;
};

const ZONES: ZoneDef[] = [
  { key: 'clinic', label: 'Clinic', priority: 100, color: '#ff5d5d' },
  { key: 'homes', label: 'Homes', priority: 80, color: '#3ddc84' },
  { key: 'shops', label: 'Shops', priority: 60, color: '#35d3ff' },
];

function ZoneIcon({ zone, color }: { zone: ZoneDef['key']; color: string }) {
  if (zone === 'clinic') return <Hospital size={18} color={color} aria-hidden />;
  if (zone === 'homes') return <House size={18} color={color} aria-hidden />;
  return <Store size={18} color={color} aria-hidden />;
}

export function ZonesPanel({ req, alloc, highlight }: ZonesPanelProps) {
  return (
    <section
      className="@container rounded-2xl p-4 sm:p-5"
      style={{
        background: 'rgba(13,18,25,0.62)',
        border: '1px solid rgba(255,255,255,0.08)',
        backdropFilter: 'blur(12px)',
      }}
    >
      <div className="mb-4 flex items-center gap-2">
        <House size={18} color="#3ddc84" aria-hidden />
        <h2 className="font-display text-base font-semibold text-[#eef2f6]">Community zones</h2>
        <span className="font-body rounded border border-[rgba(255,255,255,0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[#9aa7b4] uppercase">
          sim
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 @min-[430px]:grid-cols-3">
        {ZONES.map((z) => {
          const served = alloc[z.key];
          const requested = req[z.key];
          const pct = requested <= 0 ? 100 : Math.max(0, Math.min(100, (served / requested) * 100));
          const shortfall = requested - served > 0.5;
          const hot = highlight === z.key;
          return (
            <div
              key={z.key}
              className="rounded-xl p-3 transition-shadow"
              style={{
                background: hot ? `${z.color}14` : 'rgba(255,255,255,0.03)',
                border: `1px solid ${hot ? `${z.color}aa` : 'rgba(255,255,255,0.08)'}`,
                boxShadow: hot ? `0 0 0 1px ${z.color}88, 0 0 18px ${z.color}44` : 'none',
              }}
            >
              <div className="mb-2 flex items-center gap-2">
                <ZoneIcon zone={z.key} color={z.color} />
                <span className="font-display text-sm font-semibold text-[#eef2f6]">{z.label}</span>
                <span
                  className="font-body ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums"
                  style={{ background: `${z.color}22`, color: z.color, border: `1px solid ${z.color}55` }}
                >
                  P{z.priority}
                </span>
              </div>
              <div className="font-display text-xl font-semibold whitespace-nowrap text-[#eef2f6] tabular-nums">
                {Math.round(served).toLocaleString()}
                <span className="text-sm font-normal text-[#9aa7b4]">
                  {' '}
                  / {Math.round(requested).toLocaleString()} W
                </span>
              </div>
              <div className="font-body mt-0.5 text-[11px] text-[#9aa7b4]">served / requested</div>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full"
                style={{ background: 'rgba(255,255,255,0.08)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{ width: `${pct}%`, background: z.color }}
                />
              </div>
              <div
                className="font-body mt-1.5 text-[11px] tabular-nums"
                style={{ color: shortfall ? '#f5b301' : '#3ddc84' }}
              >
                {shortfall ? `${pct.toFixed(0)}% served — shed` : 'fully served'}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
