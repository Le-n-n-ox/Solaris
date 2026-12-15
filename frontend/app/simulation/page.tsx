'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { BatteryCharging, PlugZap, Sun, Zap } from 'lucide-react';
import { useSolarisContext } from '@/components/SolarisProvider';
import { DecisionPanel } from '@/components/panels/DecisionPanel';
import { AlertsPanel } from '@/components/panels/AlertsPanel';
import { KpiTile } from '@/components/viz/KpiTile';
import { Reveal } from '@/components/viz/Reveal';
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

/** Page 1: the 3D village plus headline numbers and the latest AI decision. */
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

  const kpi = (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Reveal i={5}>
        <KpiTile icon={<Sun size={14} aria-hidden />} label="Solar now" value={s.snap.solarW} unit="W" color="#f5b301" />
      </Reveal>
      <Reveal i={6}>
        <KpiTile icon={<BatteryCharging size={14} aria-hidden />} label="Battery" value={s.snap.soc} unit="% SOC" color="#3ddc84" />
      </Reveal>
      <Reveal i={7}>
        <KpiTile icon={<Zap size={14} aria-hidden />} label="Community load" value={load} unit="W" color="#35d3ff" />
      </Reveal>
      <Reveal i={8}>
        <KpiTile icon={<PlugZap size={14} aria-hidden />} label="EV session" value={s.snap.sessionKwh} unit="kWh" color="#c79bff" decimals={2} hint={`Status: ${s.snap.evStatus}`} />
      </Reveal>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Top row fits the viewport between the sticky header and the fixed dock, so the 3D
          view is never stretched by the side cards nor hidden under the dock. */}
      <div className="grid gap-4 lg:h-[max(440px,calc(100vh_-_480px))] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)]">
        {/* Centre: the 3D village (first on phones). */}
        <Reveal i={0} className="order-1 lg:order-2 lg:[&>div]:h-full">
          <div className="panel-surface relative h-[52vh] min-h-[340px] overflow-hidden rounded-3xl lg:h-full lg:min-h-0">
            <VillageScene snap={s.snap} autoRotate={s.autoRotate && !s.tourRunning} camGoal={s.camGoal} onFocus={s.focusOn} />
            <span className="font-body pointer-events-none absolute top-3 left-3 rounded-md border border-[rgb(var(--fg-rgb)/0.1)] bg-black/55 px-2 py-1 text-[11px] text-[#e9f3e4] backdrop-blur-md">
              Drag to orbit · click a building to focus
            </span>
          </div>
        </Reveal>

        {/* Left: Energy + Community */}
        <div className="order-2 grid gap-4 sm:grid-cols-2 lg:order-1 lg:flex lg:min-h-0 lg:flex-col">
          <Reveal i={1} className="flex lg:flex-1 [&>a]:w-full">
            <ChartCard href="/simulation/energy" eyebrow="Energy" title="Solar vs load" stat={<span className="font-display text-sm font-semibold text-[color-mix(in_srgb,#f5b301_60%,var(--c-text))]"><AnimatedNumber value={s.snap.solarW} /> W</span>}>
              <EnergyMini history={history} />
            </ChartCard>
          </Reveal>
          <Reveal i={2} className="flex lg:flex-1 [&>a]:w-full">
            <ChartCard href="/simulation/community" eyebrow="Community" title="Demand served">
              <CommunityRise req={req} alloc={alloc} />
            </ChartCard>
          </Reveal>
        </div>

        {/* Right: Insights */}
        <div className="order-3 grid gap-4 sm:grid-cols-2 lg:flex lg:min-h-0 lg:flex-col">
          <Reveal i={3} className="flex lg:flex-1 [&>a]:w-full">
            <ChartCard href="/simulation/insights" eyebrow="Insights" title="60-min AI forecast" stat={<span className="font-body text-[10px] text-[var(--c-muted)]">{s.forecastMape === null ? 'MAPE —' : `MAPE ${s.forecastMape.toFixed(1)}%`}</span>}>
              <ForecastMini forecast={forecast} />
            </ChartCard>
          </Reveal>
          <Reveal i={4} className="flex lg:flex-1 [&>a]:w-full">
            <ChartCard href="/simulation/insights#baseline" eyebrow="Insights" title="Solaris vs unmanaged">
              <VersusBars solaris={s.comparison.solaris} baseline={s.comparison.baseline} />
            </ChartCard>
          </Reveal>
        </div>
      </div>

      {kpi}

      <div className="grid gap-4 lg:grid-cols-2">
        <Reveal i={5}>
          <DecisionPanel
            latest={latest}
            history={s.snap.decisions}
            ai={s.ai && !s.ai.fallback ? { headline: s.ai.headline, reason: s.ai.reason, model: s.ai.model } : null}
          />
        </Reveal>
        <Reveal i={6}>
          <AlertsPanel alerts={s.snap.alerts} />
        </Reveal>
      </div>
    </div>
  );
}
