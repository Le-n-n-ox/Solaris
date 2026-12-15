'use client';

import dynamic from 'next/dynamic';
import { BatteryCharging, PlugZap, Sun, Zap } from 'lucide-react';
import { useSolarisContext } from '@/components/SolarisProvider';
import { DecisionPanel } from '@/components/panels/DecisionPanel';
import { AlertsPanel } from '@/components/panels/AlertsPanel';
import { KpiTile } from '@/components/viz/KpiTile';
import { Reveal } from '@/components/viz/Reveal';

const VillageScene = dynamic(() => import('@/components/VillageScene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center text-sm text-[#8fa597]">
      <span className="shimmer rounded-lg px-4 py-2">Loading 3D village…</span>
    </div>
  ),
});

/** Page 1: the 3D village plus headline numbers and the latest AI decision. */
export default function OverviewPage(): React.JSX.Element {
  const s = useSolarisContext();
  const latest = s.snap.decisions[0] ?? null;
  const load = s.snap.alloc.clinic + s.snap.alloc.homes + s.snap.alloc.shops + s.snap.alloc.ev;

  return (
    <div className="space-y-4">
      <Reveal i={0}>
        <div className="panel-surface relative h-[52vh] min-h-[320px] overflow-hidden rounded-3xl lg:h-[58vh]">
          <VillageScene snap={s.snap} autoRotate={s.autoRotate && !s.tourRunning} camGoal={s.camGoal} onFocus={s.focusOn} />
          <span className="font-body pointer-events-none absolute top-3 left-3 rounded-md border border-white/10 bg-black/55 px-2 py-1 text-[11px] text-[#cfe0cc] backdrop-blur-md">
            Drag to orbit · click a building to focus
          </span>
        </div>
      </Reveal>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Reveal i={1}>
          <KpiTile icon={<Sun size={14} aria-hidden />} label="Solar now" value={s.snap.solarW} unit="W" color="#f5b301" />
        </Reveal>
        <Reveal i={2}>
          <KpiTile icon={<BatteryCharging size={14} aria-hidden />} label="Battery" value={s.snap.soc} unit="% SOC" color="#3ddc84" />
        </Reveal>
        <Reveal i={3}>
          <KpiTile icon={<Zap size={14} aria-hidden />} label="Community load" value={load} unit="W" color="#35d3ff" />
        </Reveal>
        <Reveal i={4}>
          <KpiTile icon={<PlugZap size={14} aria-hidden />} label="EV session" value={s.snap.sessionKwh} unit="kWh" color="#5eead4" decimals={2} hint={`Status: ${s.snap.evStatus}`} />
        </Reveal>
      </div>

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
