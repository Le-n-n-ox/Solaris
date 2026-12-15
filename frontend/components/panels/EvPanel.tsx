'use client';

import { CirclePause, Clock, CreditCard, Leaf, PlugZap } from 'lucide-react';
import type { EvStatus } from './types';

type EvPanelProps = {
  status: EvStatus;
  powerW: number;
  solarSharePct: number;
  etaMin: number | null;
  sessionKwh: number;
  /** Click-to-focus highlight from the 3D scene. */
  highlight?: boolean;
  /** Opens the Paystack (test mode) pay-and-charge dialog. */
  onCharge?: () => void;
};

type StatusMeta = { label: string; color: string; blurb: string };

const STATUS: Record<EvStatus, StatusMeta> = {
  idle: { label: 'Idle', color: 'var(--c-muted)', blurb: 'No e-boda connected.' },
  charging: { label: 'Charging', color: '#3ddc84', blurb: 'Charging at full allocated power.' },
  throttled: { label: 'Throttled', color: '#f5b301', blurb: 'Power reduced to protect homes and clinic.' },
  delayed: { label: 'Delayed', color: '#ff5d5d', blurb: 'Waiting for solar or off-peak window.' },
  done: { label: 'Done', color: '#35d3ff', blurb: 'Session complete.' },
};

export function EvPanel({ status, powerW, solarSharePct, etaMin, sessionKwh, highlight, onCharge }: EvPanelProps) {
  const meta = STATUS[status];
  const solarClamped = Math.max(0, Math.min(100, solarSharePct));
  const hot = highlight === true;

  return (
    <section
      className="panel-surface rounded-2xl p-4 transition-shadow sm:p-5"
      style={{
        border: `1px solid ${hot ? 'rgba(53,211,255,0.65)' : 'rgb(var(--fg-rgb) / 0.08)'}`,
        boxShadow: hot ? '0 0 0 1px rgba(53,211,255,0.5), 0 0 18px rgba(53,211,255,0.25)' : 'none',
      }}
    >
      <div className="mb-4 flex items-center gap-2">
        <PlugZap size={18} color="#35d3ff" aria-hidden />
        <h2 className="font-display text-base font-semibold text-[var(--c-text)]">EV charging</h2>
        <span className="font-body rounded border border-[rgb(var(--fg-rgb) / 0.12)] px-1.5 py-0.5 text-[10px] tracking-wider text-[var(--c-muted)] uppercase">
          sim
        </span>
        <span
          className="font-body ml-auto flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
          style={{ background: `${meta.color}22`, color: meta.color, border: `1px solid ${meta.color}55` }}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: meta.color }}
          />
          {meta.label}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div
          className="metric-tile rounded-xl p-3"
        >
          <div className="font-body mb-1 flex items-center gap-1.5 text-xs text-[var(--c-muted)]">
            <PlugZap size={13} aria-hidden /> Power
          </div>
          <div className="font-display text-xl font-semibold text-[var(--c-text)] tabular-nums">
            {Math.round(powerW).toLocaleString()} <span className="text-sm font-normal text-[var(--c-muted)]">W</span>
          </div>
        </div>
        <div
          className="metric-tile rounded-xl p-3"
        >
          <div className="font-body mb-1 flex items-center gap-1.5 text-xs text-[var(--c-muted)]">
            <Clock size={13} aria-hidden /> ETA
          </div>
          <div className="font-display text-xl font-semibold text-[var(--c-text)] tabular-nums">
            {etaMin === null ? '—' : `${Math.round(etaMin)} min`}
          </div>
        </div>
        <div
          className="metric-tile rounded-xl p-3"
        >
          <div className="font-body mb-1 flex items-center gap-1.5 text-xs text-[var(--c-muted)]">
            <CirclePause size={13} aria-hidden /> Session energy
          </div>
          <div className="font-display text-xl font-semibold text-[var(--c-text)] tabular-nums">
            {sessionKwh.toFixed(2)} <span className="text-sm font-normal text-[var(--c-muted)]">kWh</span>
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="font-body mb-1 flex items-center gap-1.5 text-xs text-[var(--c-muted)]">
          <Leaf size={13} color="#3ddc84" aria-hidden /> Solar share of charge
          <span className="ml-auto text-[var(--c-text)] tabular-nums">{solarClamped.toFixed(0)} %</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full" style={{ background: 'rgb(var(--fg-rgb) / 0.08)' }}>
          <div
            className="h-full rounded-full transition-all duration-700 ease-out"
            style={{ width: `${solarClamped}%`, background: 'linear-gradient(90deg,#f5b301,#3ddc84)' }}
          />
        </div>
      </div>

      <p className="font-body mt-3 text-xs text-[var(--c-muted)]">{meta.blurb} Figures are simulated.</p>
      {onCharge && (
        <button
          type="button"
          onClick={onCharge}
          className="font-body mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#35d3ff]/50 bg-[#35d3ff]/10 px-3 py-2 text-xs font-semibold text-[#35d3ff] transition-colors hover:bg-[#35d3ff]/20"
        >
          <CreditCard size={14} aria-hidden /> Pay &amp; charge (Paystack test)
        </button>
      )}
    </section>
  );
}
