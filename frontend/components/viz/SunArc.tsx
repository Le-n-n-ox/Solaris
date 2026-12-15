import { memo } from 'react';

/** The sun travelling its 06:00–18:00 arc; glows with real solar output, drops below the horizon at night. */
export const SunArc = memo(function SunArc({ timeHrs, solarW, peakW = 800 }: { timeHrs: number; solarW: number; peakW?: number }) {
  const day = (timeHrs - 6) / 12; // 0 at sunrise … 1 at sunset
  const up = day >= 0 && day <= 1;
  const k = Math.max(-0.12, Math.min(1.12, day));
  const ang = Math.PI * (1 - k);
  const cx = 160 + Math.cos(ang) * 130;
  const cy = 150 - Math.sin(ang) * 112;
  const power = Math.max(0, Math.min(1, solarW / peakW));
  const clock = `${String(Math.floor(timeHrs) % 24).padStart(2, '0')}:${String(Math.floor((timeHrs % 1) * 60)).padStart(2, '0')}`;
  return (
    <svg viewBox="0 0 320 190" className="h-auto w-full" role="img" aria-label={`Sun position at ${clock}, ${Math.round(solarW)} watts of solar`}>
      <defs>
        <radialGradient id="sun-glow">
          <stop offset="0%" stopColor="#ffd34d" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#f5b301" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sky-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f5b301" stopOpacity={0.05 + power * 0.22} />
          <stop offset="100%" stopColor="#f5b301" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M30,150 A130,112 0 0 1 290,150 Z" fill="url(#sky-fill)" />
      <path d="M30,150 A130,112 0 0 1 290,150" fill="none" stroke="rgb(var(--accent-rgb) / 0.35)" strokeWidth="1.5" strokeDasharray="3 6" />
      <line x1="14" y1="150" x2="306" y2="150" stroke="rgb(var(--accent-rgb) / 0.3)" />
      {[6, 9, 12, 15, 18].map((h) => {
        const a = Math.PI * (1 - (h - 6) / 12);
        return (
          <text key={h} x={160 + Math.cos(a) * 146} y={150 - Math.sin(a) * 126 + 4} fill="var(--c-muted)" fontSize="9" textAnchor="middle">
            {h}
          </text>
        );
      })}
      <g style={{ transform: `translate(${cx}px, ${cy}px)`, transition: 'transform 1s linear', opacity: up ? 1 : 0.35 }}>
        <circle r={22 + power * 16} fill="url(#sun-glow)" opacity={0.35 + power * 0.65} />
        <circle r="9" fill={up ? '#ffc933' : '#6b7d70'} />
      </g>
      <text x="160" y="176" textAnchor="middle" fill="var(--c-text)" fontSize="15" fontWeight="600">
        {Math.round(solarW)} W
      </text>
      <text x="160" y="127" textAnchor="middle" fill="var(--c-muted)" fontSize="10">
        {clock} · {up ? 'daylight' : 'night'}
      </text>
    </svg>
  );
});
