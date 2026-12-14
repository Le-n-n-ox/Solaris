'use client';

import { BellOff, CircleAlert, Info, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { AlertItem } from './types';

type AlertsPanelProps = {
  alerts: AlertItem[];
};

const LEVEL_COLOR: Record<AlertItem['level'], string> = {
  info: '#35d3ff',
  warn: '#f5b301',
  crit: '#ff5d5d',
};

function LevelIcon({ level }: { level: AlertItem['level'] }) {
  if (level === 'crit') return <CircleAlert size={16} color={LEVEL_COLOR.crit} aria-hidden />;
  if (level === 'warn') return <TriangleAlert size={16} color={LEVEL_COLOR.warn} aria-hidden />;
  return <Info size={16} color={LEVEL_COLOR.info} aria-hidden />;
}

function fmtClock(t: number): string {
  const mins = Math.max(0, Math.round(t));
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function AlertsPanel({ alerts }: AlertsPanelProps) {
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
        <ShieldAlert size={18} color="#f5b301" aria-hidden />
        <h2 className="font-display text-base font-semibold text-[#eef2f6]">Alerts</h2>
        <span className="font-body rounded border border-[rgba(255,255,255,0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[#9aa7b4] uppercase">
          sim
        </span>
        {alerts.length > 0 && (
          <span className="font-body ml-auto rounded-full bg-[rgba(255,93,93,0.15)] px-2 py-0.5 text-[11px] font-semibold text-[#ff5d5d] tabular-nums">
            {alerts.length}
          </span>
        )}
      </div>

      {alerts.length === 0 ? (
        <div className="font-body flex flex-col items-center gap-2 rounded-xl py-8 text-center text-sm text-[#9aa7b4]">
          <BellOff size={22} aria-hidden />
          <span>No alerts — grid nominal (simulation).</span>
        </div>
      ) : (
        <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
          {alerts.map((a) => (
            <li
              key={a.id}
              className="flex items-start gap-2.5 rounded-xl p-3"
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderLeft: `3px solid ${LEVEL_COLOR[a.level]}`,
              }}
            >
              <span className="mt-0.5 shrink-0">
                <LevelIcon level={a.level} />
              </span>
              <span className="font-body text-sm text-[#eef2f6]">{a.message}</span>
              <span className="font-body ml-auto shrink-0 text-xs text-[#9aa7b4] tabular-nums">
                {fmtClock(a.t)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
