'use client';

import { useSolarisContext } from '@/components/SolarisProvider';
import { ForecastPanel } from '@/components/panels/ForecastPanel';
import { BaselinePanel } from '@/components/panels/BaselinePanel';
import { DecisionPanel } from '@/components/panels/DecisionPanel';
import { Reveal } from '@/components/viz/Reveal';

/** Page 4: AI forecast, explainable decisions, and Solaris vs baseline. */
export default function InsightsPage(): React.JSX.Element {
  const s = useSolarisContext();
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Reveal i={0}>
          <ForecastPanel forecast={s.forecast} mae={s.forecastMae} mape={s.forecastMape} modelName={s.forecastModel} />
        </Reveal>
        <Reveal i={1}>
          <DecisionPanel
            latest={s.snap.decisions[0] ?? null}
            history={s.snap.decisions}
            ai={s.ai && !s.ai.fallback ? { headline: s.ai.headline, reason: s.ai.reason, model: s.ai.model } : null}
          />
        </Reveal>
      </div>
      <Reveal i={2}>
        <div id="baseline" className="scroll-mt-40">
          <BaselinePanel />
        </div>
      </Reveal>
    </div>
  );
}
