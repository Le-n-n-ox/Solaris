'use client';

import type { ReactNode } from 'react';

type Props = {
  /** 0..100 */
  value: number;
  color: string;
  label: string;
  sub?: ReactNode;
  size?: number;
};

/** Radial progress ring whose arc animates via CSS transition. */
export function Gauge({ value, color, label, sub, size = 132 }: Props) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center" role="img" aria-label={`${label} ${Math.round(pct)} percent`}>
      <svg width={size} height={size} viewBox="0 0 120 120">
        <defs>
          <filter id={`glow-${label}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(var(--fg-rgb) / 0.08)" strokeWidth="9" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          transform="rotate(-90 60 60)"
          filter={`url(#glow-${label})`}
          style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.22,1,0.36,1), stroke 0.4s' }}
        />
        <text x="60" y="63" textAnchor="middle" className="font-display" fill="var(--c-text)" fontSize="26" fontWeight="600">
          {Math.round(pct)}
        </text>
        <text x="60" y="80" textAnchor="middle" fill="var(--c-muted)" fontSize="10">
          %
        </text>
      </svg>
      <div className="font-body -mt-1 text-xs font-semibold text-[var(--c-text)]">{label}</div>
      {sub !== undefined && <div className="font-body text-[11px] text-[var(--c-muted)] tabular-nums">{sub}</div>}
    </div>
  );
}
