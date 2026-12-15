import { memo } from 'react';

/** Liquid battery: the level eases to the state of charge, with a rolling wave and rising bubbles while charging. */
export const BatteryTank = memo(function BatteryTank({ soc, netW }: { soc: number; netW: number }) {
  const pct = Math.max(0, Math.min(100, soc));
  const color = pct < 20 ? '#ff5d5d' : pct < 45 ? '#f5b301' : '#3ddc84';
  const top = 12 + (1 - pct / 100) * 116;
  const charging = netW > 1;
  const draining = netW < -1;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 120 150" className="h-44 w-auto shrink-0" role="img" aria-label={`Battery at ${Math.round(pct)} percent`}>
        <defs>
          <clipPath id="tank-clip">
            <rect x="14" y="12" width="92" height="116" rx="14" />
          </clipPath>
          <linearGradient id="tank-liquid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.95" />
            <stop offset="100%" stopColor={color} stopOpacity="0.45" />
          </linearGradient>
        </defs>
        <rect x="42" y="3" width="36" height="9" rx="3" fill="rgb(var(--accent-rgb) / 0.4)" />
        <rect x="14" y="12" width="92" height="116" rx="14" fill="rgb(var(--fg-rgb) / 0.04)" stroke="rgb(var(--accent-rgb) / 0.45)" strokeWidth="1.5" />
        <g clipPath="url(#tank-clip)">
          <g style={{ transform: `translateY(${top}px)`, transition: 'transform 1.2s cubic-bezier(0.22,1,0.36,1)' }}>
            <g className="wave-a">
              <path d="M-92,6 Q-69,-4 -46,6 T0,6 T46,6 T92,6 T138,6 T184,6 T230,6 V140 H-92 Z" fill="url(#tank-liquid)" />
            </g>
            <g className="wave-b" opacity="0.45">
              <path d="M-92,8 Q-69,0 -46,8 T0,8 T46,8 T92,8 T138,8 T184,8 T230,8 V140 H-92 Z" fill={color} />
            </g>
            {charging &&
              [28, 52, 78].map((x, i) => (
                <circle key={x} cx={x + 14} cy="100" r={2.2 + (i % 2)} fill="#fff" opacity="0.6" className="bubble" style={{ animationDelay: `${i * 0.7}s` }} />
              ))}
          </g>
        </g>
        <text x="60" y="76" textAnchor="middle" fill="#fff" fontSize="26" fontWeight="700" style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.45)', strokeWidth: 3 }}>
          {Math.round(pct)}%
        </text>
      </svg>
      <div className="min-w-0 text-sm">
        <div className="font-display text-lg font-semibold text-[var(--c-text)]">{pct < 20 ? 'Low reserve' : pct < 45 ? 'Moderate' : 'Healthy'}</div>
        <div className="mt-0.5 text-xs text-[var(--c-muted)] tabular-nums">
          {charging ? `Charging +${Math.round(netW)} W` : draining ? `Discharging ${Math.round(netW)} W` : 'Holding steady'}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-[var(--c-muted)]">
          <span className="metric-tile rounded-md px-2 py-1">Floor 20%</span>
          <span className="metric-tile rounded-md px-2 py-1">Clinic reserve first</span>
        </div>
      </div>
    </div>
  );
});
