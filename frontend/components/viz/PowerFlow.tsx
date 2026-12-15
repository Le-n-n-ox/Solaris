'use client';

import type { Allocation } from '@/components/panels/types';

type Props = { solarW: number; alloc: Allocation; soc: number };

type Node = { key: string; label: string; color: string; x: number; y: number; w: number };

/** Animated single-line energy diagram: wire thickness/speed scale with watts, battery reverses when discharging. */
export function PowerFlow({ solarW, alloc, soc }: Props) {
  const solar = { x: 70, y: 150 };
  const hub = { x: 270, y: 150 };
  const batt = { x: 270, y: 262 };
  const loads: Node[] = [
    { key: 'clinic', label: 'Clinic', color: '#ff5d5d', x: 500, y: 36, w: alloc.clinic },
    { key: 'homes', label: 'Homes', color: '#3ddc84', x: 500, y: 112, w: alloc.homes },
    { key: 'shops', label: 'Shops', color: '#35d3ff', x: 500, y: 188, w: alloc.shops },
    { key: 'ev', label: 'E-boda', color: '#f5b301', x: 500, y: 264, w: alloc.ev },
  ];
  const discharging = alloc.dischargeW > 1;
  const battW = discharging ? alloc.dischargeW : alloc.batteryCharge;
  const width = (w: number): number => 1.5 + Math.min(7, w / 160);
  const dur = (w: number): string => `${Math.max(0.35, 1.6 - w / 700).toFixed(2)}s`;

  const wire = (
    key: string,
    d: string,
    w: number,
    color: string,
    reverse = false,
  ) => (
    <g key={key}>
      <path d={d} fill="none" stroke="rgb(var(--fg-rgb) / 0.07)" strokeWidth={width(w) + 3} strokeLinecap="round" />
      {w > 1 && (
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={width(w)}
          strokeLinecap="round"
          className={`flow-line ${reverse ? 'reverse' : ''}`}
          style={{ animationDuration: dur(w), filter: `drop-shadow(0 0 4px ${color})` }}
        />
      )}
    </g>
  );

  return (
    <svg viewBox="0 0 640 310" className="h-auto w-full" role="img" aria-label="Live power flow from solar and battery to community loads">
      {wire('s-h', `M ${solar.x + 34} ${solar.y} L ${hub.x - 30} ${hub.y}`, solarW, '#f5b301')}
      {wire(
        'h-b',
        `M ${hub.x} ${hub.y + 30} L ${batt.x} ${batt.y - 30}`,
        battW,
        discharging ? '#3ddc84' : '#f5b301',
        discharging,
      )}
      {loads.map((l) =>
        wire(l.key, `M ${hub.x + 30} ${hub.y} C ${hub.x + 130} ${hub.y}, ${l.x - 130} ${l.y}, ${l.x - 52} ${l.y}`, l.w, l.color),
      )}

      {/* Solar */}
      <g>
        <circle cx={solar.x} cy={solar.y} r="34" fill="rgba(245,179,1,0.1)" stroke="#f5b301" strokeOpacity="0.6" />
        <g className="sun-spin" stroke="#f5b301" strokeWidth="2" strokeLinecap="round">
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4;
            return (
              <line key={i} x1={solar.x + Math.cos(a) * 20} y1={solar.y + Math.sin(a) * 20} x2={solar.x + Math.cos(a) * 27} y2={solar.y + Math.sin(a) * 27} />
            );
          })}
        </g>
        <circle cx={solar.x} cy={solar.y} r="11" fill="#f5b301" />
        <text x={solar.x} y={solar.y + 54} textAnchor="middle" fill="var(--c-text)" fontSize="13" fontWeight="600">
          {Math.round(solarW)} W
        </text>
        <text x={solar.x} y={solar.y + 69} textAnchor="middle" fill="var(--c-muted)" fontSize="10">Solar array</text>
      </g>

      {/* Hub */}
      <g>
        <circle cx={hub.x} cy={hub.y} r="30" fill="rgba(53,211,255,0.1)" stroke="#35d3ff" strokeOpacity="0.7" />
        <path d="M 276 134 L 262 153 H 272 L 266 168 L 280 147 H 270 Z" fill="#35d3ff" />
        <text x={hub.x} y={hub.y - 40} textAnchor="middle" fill="var(--c-muted)" fontSize="10">Solaris optimizer</text>
      </g>

      {/* Battery */}
      <g>
        <rect x={batt.x - 30} y={batt.y - 30} width="60" height="60" rx="14" fill="rgba(61,220,132,0.08)" stroke="#3ddc84" strokeOpacity="0.6" />
        <rect x={batt.x - 18} y={batt.y + 18 - 36 * (soc / 100)} width="36" height={36 * (soc / 100)} rx="4" fill="#3ddc84" fillOpacity="0.85" style={{ transition: 'all 0.8s cubic-bezier(0.22,1,0.36,1)' }} />
        <rect x={batt.x - 18} y={batt.y - 18} width="36" height="36" rx="4" fill="none" stroke="rgb(var(--fg-rgb) / 0.35)" />
        <text x={batt.x + 44} y={batt.y - 2} fill="var(--c-text)" fontSize="13" fontWeight="600">{Math.round(soc)}%</text>
        <text x={batt.x + 44} y={batt.y + 13} fill="var(--c-muted)" fontSize="10">
          {battW > 1 ? `${discharging ? 'discharging' : 'charging'} ${Math.round(battW)} W` : 'idle'}
        </text>
      </g>

      {/* Loads */}
      {loads.map((l) => (
        <g key={l.key}>
          <rect x={l.x - 52} y={l.y - 22} width="150" height="44" rx="12" fill="rgb(var(--fg-rgb) / 0.04)" stroke={l.color} strokeOpacity="0.55" />
          <circle cx={l.x - 34} cy={l.y} r="5" fill={l.color} />
          <text x={l.x - 22} y={l.y - 3} fill="var(--c-text)" fontSize="12" fontWeight="600">{l.label}</text>
          <text x={l.x - 22} y={l.y + 12} fill="var(--c-muted)" fontSize="11">{Math.round(l.w)} W</text>
        </g>
      ))}
    </svg>
  );
}
