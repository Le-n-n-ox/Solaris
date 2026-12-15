'use client';

import { Brain, Crosshair, Percent, Sparkles } from 'lucide-react';
import { useSolarisContext } from '@/components/SolarisProvider';
import { useThrottled } from '@/lib/useThrottled';
import { BaselinePanel } from '@/components/panels/BaselinePanel';
import { DecisionPanel } from '@/components/panels/DecisionPanel';
import { StatTile } from '@/components/viz/StatTile';
import { Panel } from '@/components/viz/Panel';
import { Reveal } from '@/components/viz/Reveal';
import { ForecastBig, RadarCompare } from '@/components/viz/Charts';
import { DeltaCards } from '@/components/viz/DeltaCards';

/** Page 4: AI forecast, explainable decisions, and Solaris vs baseline. */
export default function InsightsPage(): React.JSX.Element {
  const s = useSolarisContext();
  const forecast = useThrottled(s.forecast, 2000);
  const { solaris, baseline } = s.comparison;
  const lift = solaris.evSolarSharePct - baseline.evSolarSharePct;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Reveal i={0}>
          <StatTile icon={<Crosshair size={14} aria-hidden />} label="Forecast MAE" value={s.forecastMae ?? 0} unit="W" color="var(--c-accent)" decimals={1} hint={s.forecastMae === null ? 'warming up' : 'mean absolute error'} />
        </Reveal>
        <Reveal i={1}>
          <StatTile icon={<Percent size={14} aria-hidden />} label="Forecast MAPE" value={s.forecastMape ?? 0} unit="%" color="#35d3ff" decimals={1} hint="vs persistence baseline" />
        </Reveal>
        <Reveal i={2}>
          <StatTile icon={<Sparkles size={14} aria-hidden />} label="EV solar lift" value={lift} unit="pts" color="#3ddc84" decimals={0} hint="Solaris minus unmanaged" />
        </Reveal>
        <Reveal i={3}>
          <StatTile icon={<Brain size={14} aria-hidden />} label="Decisions made" value={s.snap.decisions.length} unit="so far" color="#f5b301" hint={s.forecastModel} />
        </Reveal>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Reveal i={4}>
          <Panel eyebrow="Next 60 minutes" title="AI forecast" right={<span>{s.forecastModel}</span>} className="h-full">
            <ForecastBig forecast={forecast} height={310} />
          </Panel>
        </Reveal>
        <Reveal i={5}>
          <Panel eyebrow="Scorecard" title="Solaris vs unmanaged" right={<span>higher is better</span>} className="h-full">
            <RadarCompare solaris={solaris} baseline={baseline} />
          </Panel>
        </Reveal>
      </div>

      <Reveal i={6}>
        <Panel eyebrow="Metric by metric" title="What changed" right={<span>identical solar, load and hardware</span>}>
          <DeltaCards solaris={solaris} baseline={baseline} />
        </Panel>
      </Reveal>

      <Reveal i={7}>
        <DecisionPanel
          latest={s.snap.decisions[0] ?? null}
          history={s.snap.decisions}
          ai={s.ai && !s.ai.fallback ? { headline: s.ai.headline, reason: s.ai.reason, model: s.ai.model } : null}
        />
      </Reveal>

      <Reveal i={8}>
        <div id="baseline" className="scroll-mt-40">
          <BaselinePanel />
        </div>
      </Reveal>
    </div>
  );
}
