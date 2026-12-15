'use client';

import { useSolarisContext } from '@/components/SolarisProvider';
import { ZonesPanel } from '@/components/panels/ZonesPanel';
import { EvPanel } from '@/components/panels/EvPanel';
import { ZoneBars } from '@/components/viz/ZoneBars';
import { Gauge } from '@/components/viz/Gauge';
import { Reveal } from '@/components/viz/Reveal';

/** Page 3: who gets power, in priority order, and the e-boda charger. */
export default function CommunityPage(): React.JSX.Element {
  const s = useSolarisContext();
  const { req, alloc } = s.snap;
  const pct = (a: number, r: number): number => (r <= 0 ? 100 : (a / r) * 100);
  const f = s.focusKey;
  const active = s.snap.evStatus === 'charging' || s.snap.evStatus === 'throttled' || s.snap.evStatus === 'delayed';

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Reveal i={0}>
          <section className="panel-surface h-full rounded-2xl p-4 sm:p-5">
            <h2 className="font-display mb-1 text-base font-semibold text-[#e9f3e4]">Requested vs served</h2>
            <p className="font-body mb-3 text-xs text-[#8fa597]">Clinic is protected first; the e-boda flexes to whatever solar and battery can spare.</p>
            <ZoneBars req={req} alloc={alloc} />
          </section>
        </Reveal>
        <Reveal i={1}>
          <section className="panel-surface grid h-full grid-cols-2 place-items-center gap-4 rounded-2xl p-5">
            <Gauge size={116} value={pct(alloc.clinic, req.clinic)} color="#ff5d5d" label="Clinic" />
            <Gauge size={116} value={pct(alloc.homes, req.homes)} color="#3ddc84" label="Homes" />
            <Gauge size={116} value={pct(alloc.shops, req.shops)} color="#35d3ff" label="Shops" />
            <Gauge size={116} value={pct(alloc.ev, req.ev)} color="#f5b301" label="E-boda" />
          </section>
        </Reveal>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Reveal i={2}>
          <ZonesPanel req={req} alloc={alloc} highlight={f === 'clinic' || f === 'homes' || f === 'shops' ? f : null} />
        </Reveal>
        <Reveal i={3}>
          <EvPanel
            status={s.snap.evStatus}
            powerW={alloc.ev}
            solarSharePct={s.snap.evSolarShare}
            etaMin={active && Number.isFinite(s.snap.evEtaMin) ? s.snap.evEtaMin : null}
            sessionKwh={s.snap.sessionKwh}
            highlight={f === 'ev'}
          />
        </Reveal>
      </div>
    </div>
  );
}
