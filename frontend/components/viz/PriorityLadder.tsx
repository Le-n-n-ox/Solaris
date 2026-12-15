import { memo } from 'react';
import { Hospital, House, PlugZap, Store } from 'lucide-react';
import type { Allocation, ZoneRequest } from '@/components/panels/types';
import { ZONE_COLORS } from './Charts';

const ROWS = [
  { key: 'clinic', label: 'Clinic', prio: 100, note: 'Always protected', icon: Hospital },
  { key: 'homes', label: 'Homes', prio: 80, note: 'Evening priority', icon: House },
  { key: 'shops', label: 'Shops', prio: 60, note: 'Shed before homes', icon: Store },
  { key: 'ev', label: 'E-boda charging', prio: 50, note: 'Flexible: moves to solar surplus', icon: PlugZap },
] as const;

/** Priority ladder: each consumer in dispatch order with a live served-vs-requested bar and status. */
export const PriorityLadder = memo(function PriorityLadder({ req, alloc, highlight }: { req: ZoneRequest; alloc: Allocation; highlight: string | null }) {
  return (
    <ol className="flex flex-col gap-2.5">
      {ROWS.map(({ key, label, prio, note, icon: Icon }, i) => {
        const requested = req[key];
        const served = alloc[key];
        const pct = requested <= 0 ? 100 : Math.max(0, Math.min(100, (served / requested) * 100));
        const short = requested - served > 0.5;
        const idle = requested <= 0.5;
        const color = ZONE_COLORS[key];
        const status = idle ? 'Idle' : !short ? 'Fully served' : pct < 5 ? 'Shed' : 'Throttled';
        const hot = highlight === key;
        return (
          <li
            key={key}
            className="reveal rounded-2xl border p-3 transition-colors"
            style={{
              ['--i' as string]: i,
              borderColor: hot ? color : 'rgb(var(--accent-rgb) / 0.12)',
              background: hot ? `${color}14` : 'rgb(var(--fg-rgb) / 0.025)',
              boxShadow: hot ? `0 0 0 1px ${color}77, 0 0 22px ${color}33` : 'none',
            }}
          >
            <div className="mb-2 flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: `${color}22`, color }}>
                <Icon size={16} aria-hidden />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-sm font-semibold text-[var(--c-text)]">{label}</div>
                <div className="truncate text-[11px] text-[var(--c-muted)]">{note}</div>
              </div>
              <span className="rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wide" style={{ color, borderColor: `${color}66` }}>
                P{prio}
              </span>
              <span
                className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${short && !idle ? 'pulse-soft' : ''}`}
                style={{ background: idle ? 'rgb(var(--fg-rgb) / 0.06)' : short ? '#f5b30122' : '#3ddc8422', color: idle ? 'var(--c-muted)' : `color-mix(in srgb, ${short ? '#f5b301' : '#3ddc84'} 55%, var(--c-text))` }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'currentColor' }} />
                {status}
              </span>
            </div>
            <div className="relative h-2.5 overflow-hidden rounded-full bg-[rgb(var(--fg-rgb)/0.07)]">
              {short && !idle && <div className="absolute inset-0 opacity-40" style={{ background: 'repeating-linear-gradient(45deg, transparent 0 5px, rgb(var(--fg-rgb) / 0.18) 5px 7px)' }} />}
              <div className="relative h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${color}88, ${color})`, boxShadow: `0 0 14px ${color}77` }} />
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-[var(--c-muted)] tabular-nums">
              <span>
                {Math.round(served)} / {Math.round(requested)} W
              </span>
              <span>{Math.round(pct)}%</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
});
