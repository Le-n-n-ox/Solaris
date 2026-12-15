import { memo, useId, useMemo } from 'react';

/** Tiny trend line with a gradient fill that draws itself in. Pure SVG, no chart library. */
export const Sparkline = memo(function Sparkline({
  data,
  color,
  height = 34,
  min,
  max,
}: {
  data: number[];
  color: string;
  height?: number;
  min?: number;
  max?: number;
}) {
  const id = useId().replace(/:/g, '');
  const { line, area } = useMemo(() => {
    const pts = data.length > 1 ? data : [0, 0];
    const lo = min ?? Math.min(...pts);
    const hi = max ?? Math.max(...pts);
    const span = hi - lo || 1;
    const w = 100;
    const xy = pts.map((v, i) => `${((i / (pts.length - 1)) * w).toFixed(2)},${(height - 3 - ((v - lo) / span) * (height - 6)).toFixed(2)}`);
    return { line: `M${xy.join(' L')}`, area: `M0,${height} L${xy.join(' L')} L${w},${height} Z` };
  }, [data, height, min, max]);
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.45" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} className="fade-in-slow" />
      <path d={line} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="draw-line" />
    </svg>
  );
});
