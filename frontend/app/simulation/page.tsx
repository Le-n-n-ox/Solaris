'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, BatteryCharging, ChevronLeft, ChevronRight, Pin, PinOff, PlugZap, Sun, Zap } from 'lucide-react';
import { useSolarisContext } from '@/components/SolarisProvider';
import { DecisionPanel } from '@/components/panels/DecisionPanel';
import { AlertsPanel } from '@/components/panels/AlertsPanel';
import { useThrottled } from '@/lib/useThrottled';
import { AnimatedNumber } from '@/components/viz/AnimatedNumber';
import { ChartCard, CommunityRise, EnergyMini, ForecastMini, VersusBars } from '@/components/viz/OverviewCharts';

const VillageScene = dynamic(() => import('@/components/VillageScene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center text-sm text-[var(--c-muted)]">
      <span className="shimmer rounded-lg px-4 py-2">Loading 3D village…</span>
    </div>
  ),
});

/**
 * Edge drawer: hidden off-screen, slides in when the pointer reaches its screen edge
 * (or hovers the tab), slides away when the pointer leaves. Click the tab or pin to keep it open.
 */
function EdgeDrawer({ side, label, children }: { side: 'left' | 'right'; label: string; children: ReactNode }) {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enter = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setHover(true);
  }, []);
  const leave = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHover(false), 350);
  }, []);
  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);
  const open = hover || pinned;
  const left = side === 'left';
  const Chevron = left ? ChevronRight : ChevronLeft;

  return (
    <>
      {/* Invisible hot zone along the screen edge. */}
      <div
        aria-hidden
        onMouseEnter={enter}
        className={`absolute top-0 bottom-0 z-20 w-7 ${left ? 'left-0' : 'right-0'}`}
      />
      {/* Edge tab (always visible while closed). */}
      <button
        type="button"
        onMouseEnter={enter}
        onMouseLeave={leave}
        onClick={() => setPinned((p) => !p)}
        aria-expanded={open}
        aria-label={`${open ? 'Hide' : 'Show'} ${label}`}
        className={`absolute top-1/2 z-20 flex -translate-y-1/2 items-center gap-1.5 border border-[rgb(var(--fg-rgb)/0.14)] bg-[var(--c-panel)]/90 px-1.5 py-3 text-[11px] font-semibold text-[var(--c-text)] shadow-lg backdrop-blur-md transition-opacity duration-300 [writing-mode:vertical-rl] ${
          left ? 'left-0 rounded-r-xl border-l-0' : 'right-0 rounded-l-xl border-r-0'
        } ${open ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      >
        <Chevron size={14} aria-hidden className="rotate-90" />
        <BarChart3 size={13} aria-hidden className="rotate-90" />
        {label}
      </button>
      {/* The drawer itself. */}
      <aside
        onMouseEnter={enter}
        onMouseLeave={leave}
        aria-label={label}
        className={`slim-scroll absolute top-16 bottom-24 z-20 flex w-[min(380px,86vw)] flex-col gap-3 overflow-y-auto rounded-3xl border border-[rgb(var(--fg-rgb)/0.1)] bg-[var(--c-bg)]/80 p-3 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-out ${
          left ? 'left-3' : 'right-3'
        } ${open ? 'translate-x-0' : left ? '-translate-x-[110%]' : 'translate-x-[110%]'}`}
      >
        <div className="flex items-center justify-between px-1">
          <span className="eyebrow-lime">{label}</span>
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            title={pinned ? 'Unpin (auto-hide)' : 'Pin open'}
            className="rounded-lg p-1 text-[var(--c-muted)] hover:bg-[rgb(var(--fg-rgb)/0.08)] hover:text-[var(--c-text)]"
          >
            {pinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />}
          </button>
        </div>
        {children}
      </aside>
    </>
  );
}

function Stat({ icon, label, value, unit, color, decimals = 0 }: { icon: ReactNode; label: string; value: number; unit: string; color: string; decimals?: number }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[rgb(var(--fg-rgb)/0.12)] bg-[var(--c-panel)]/80 px-3 py-1.5 shadow-lg backdrop-blur-md">
      <span style={{ color }}>{icon}</span>
      <span className="text-[10px] tracking-wide text-[var(--c-muted)] uppercase">{label}</span>
      <span className="font-display text-sm font-semibold text-[var(--c-text)] tabular-nums">
        <AnimatedNumber value={value} decimals={decimals} />
        <span className="ml-0.5 text-[10px] font-normal text-[var(--c-muted)]">{unit}</span>
      </span>
    </div>
  );
}

/** Page 1: the 3D village fills the screen; stats slide in from the edges on demand. */
export default function OverviewPage(): React.JSX.Element {
  const s = useSolarisContext();
  const latest = s.snap.decisions[0] ?? null;
  // Heavy SVG charts redraw ~1 Hz, not at the 4 Hz sim rate (keeps the 3D canvas smooth).
  const historyFull = useThrottled(s.history, 1000);
  const history = useMemo(() => {
    const step = Math.max(1, Math.ceil(historyFull.length / 60));
    return historyFull.filter((_, i) => i % step === 0);
  }, [historyFull]);
  const forecast = useThrottled(s.forecast, 1500);
  const req = useThrottled(s.snap.req, 700);
  const alloc = useThrottled(s.snap.alloc, 700);
  const load = s.snap.alloc.clinic + s.snap.alloc.homes + s.snap.alloc.shops + s.snap.alloc.ev;
  // Portal to <body>: the page wrapper animates with a transform, which would trap `position: fixed`.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <div className="h-[60vh]" />;

  return createPortal(
    <div className="overview-stage fixed inset-x-0 bottom-0 z-0 bg-[var(--c-bg)]" style={{ top: 'var(--hdr-h, 112px)' }}>
      <div className="absolute inset-0">
        <VillageScene snap={s.snap} autoRotate={s.autoRotate && !s.tourRunning} camGoal={s.camGoal} onFocus={s.focusOn} />
      </div>

      {/* Always-on glanceable numbers. */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-wrap items-center justify-center gap-2 px-14">
        <Stat icon={<Sun size={14} aria-hidden />} label="Solar" value={s.snap.solarW} unit="W" color="#f5b301" />
        <Stat icon={<BatteryCharging size={14} aria-hidden />} label="Battery" value={s.snap.soc} unit="%" color="#3ddc84" />
        <Stat icon={<Zap size={14} aria-hidden />} label="Load" value={load} unit="W" color="#35d3ff" />
        <Stat icon={<PlugZap size={14} aria-hidden />} label="EV" value={s.snap.sessionKwh} unit="kWh" color="#c79bff" decimals={2} />
      </div>
      <span className="font-body pointer-events-none absolute bottom-24 left-1/2 z-10 -translate-x-1/2 rounded-md border border-[rgb(var(--fg-rgb)/0.1)] bg-black/45 px-2 py-1 text-[11px] text-[#e9f3e4] backdrop-blur-md">
        Drag to orbit · click a building · move to the edges for stats
      </span>

      <EdgeDrawer side="left" label="Energy & decisions">
        <div className="flex h-[230px] shrink-0 [&>a]:w-full">
          <ChartCard href="/simulation/energy" eyebrow="Energy" title="Solar vs load" stat={<span className="font-display text-sm font-semibold text-[color-mix(in_srgb,#f5b301_60%,var(--c-text))]"><AnimatedNumber value={s.snap.solarW} /> W</span>}>
            <EnergyMini history={history} />
          </ChartCard>
        </div>
        <div className="flex h-[230px] shrink-0 [&>a]:w-full">
          <ChartCard href="/simulation/community" eyebrow="Community" title="Demand served">
            <CommunityRise req={req} alloc={alloc} />
          </ChartCard>
        </div>
        <DecisionPanel
          latest={latest}
          history={s.snap.decisions}
          ai={s.ai && !s.ai.fallback ? { headline: s.ai.headline, reason: s.ai.reason, model: s.ai.model } : null}
        />
      </EdgeDrawer>

      <EdgeDrawer side="right" label="Insights & alerts">
        <div className="flex h-[230px] shrink-0 [&>a]:w-full">
          <ChartCard href="/simulation/insights" eyebrow="Insights" title="60-min AI forecast" stat={<span className="font-body text-[10px] text-[var(--c-muted)]">{s.forecastMape === null ? 'MAPE —' : `MAPE ${s.forecastMape.toFixed(1)}%`}</span>}>
            <ForecastMini forecast={forecast} />
          </ChartCard>
        </div>
        <div className="flex h-[230px] shrink-0 [&>a]:w-full">
          <ChartCard href="/simulation/insights#baseline" eyebrow="Insights" title="Solaris vs unmanaged">
            <VersusBars solaris={s.comparison.solaris} baseline={s.comparison.baseline} />
          </ChartCard>
        </div>
        <AlertsPanel alerts={s.snap.alerts} />
      </EdgeDrawer>
    </div>,
    document.body,
  );
}
