'use client';

import { useMemo } from 'react';
import { Hospital, PlugZap, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useSolarisContext } from '@/components/SolarisProvider';
import { useTrail } from '@/components/SimTrail';
import { useThrottled } from '@/lib/useThrottled';
import { EvPanel } from '@/components/panels/EvPanel';
import { StatTile } from '@/components/viz/StatTile';
import { Panel } from '@/components/viz/Panel';
import { Reveal } from '@/components/viz/Reveal';
import { PriorityLadder } from '@/components/viz/PriorityLadder';
import { RadialZones, ServedStack, ShareDonut } from '@/components/viz/Charts';
import { ZoneBars } from '@/components/viz/ZoneBars';
import { Sparkline } from '@/components/viz/Sparkline';

/** Page 3: who gets power, in priority order, and the e-boda charger. */
export default function CommunityPage(): React.JSX.Element {
  const s = useSolarisContext();
  const trail = useTrail();
  const { req, alloc } = s.snap;
  const reqT = useThrottled(req, 900);
  const allocT = useThrottled(alloc, 900);
  const total = alloc.clinic + alloc.homes + alloc.shops + alloc.ev;
  const requested = req.clinic + req.homes + req.shops + req.ev;
  const unserved = Math.max(0, requested - total);
  const clinicPct = req.clinic <= 0 ? 100 : (alloc.clinic / req.clinic) * 100;
  const f = s.focusKey;
  const active = s.snap.evStatus === 'charging' || s.snap.evStatus === 'throttled' || s.snap.evStatus === 'delayed';
  const evTrend = useMemo(() => trail.slice(-40).map((p) => p.ev), [trail]);
  const loadTrend = useMemo(() => trail.slice(-40).map((p) => p.load), [trail]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Reveal i={0}>
          <StatTile icon={<ShieldCheck size={14} aria-hidden />} label="Delivered" value={total} unit="W" color="#3ddc84" hint={`of ${Math.round(requested)} W requested`} trend={loadTrend} />
        </Reveal>
        <Reveal i={1}>
          <StatTile icon={<Hospital size={14} aria-hidden />} label="Clinic served" value={clinicPct} unit="%" color="#ff5d5d" hint={clinicPct >= 99.5 ? 'protected first' : 'AT RISK'} />
        </Reveal>
        <Reveal i={2}>
          <StatTile icon={<TriangleAlert size={14} aria-hidden />} label="Shortfall" value={unserved} unit="W" color={unserved > 1 ? '#f5b301' : '#3ddc84'} hint={unserved > 1 ? 'flexible load shed first' : 'everyone served'} />
        </Reveal>
        <Reveal i={3}>
          <StatTile icon={<PlugZap size={14} aria-hidden />} label="E-boda power" value={alloc.ev} unit="W" color="#f5b301" hint={`status: ${s.snap.evStatus}`} trend={evTrend} />
        </Reveal>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Reveal i={4}>
          <Panel eyebrow="Dispatch order" title="Priority ladder" right={<span>highest priority first</span>} className="h-full">
            <PriorityLadder req={req} alloc={alloc} highlight={f === 'clinic' || f === 'homes' || f === 'shops' || f === 'ev' ? f : null} />
          </Panel>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-2">
          <Reveal i={5}>
            <Panel eyebrow="Served" title="Request coverage">
              <RadialZones req={reqT} alloc={allocT} />
            </Panel>
          </Reveal>
          <Reveal i={6}>
            <Panel eyebrow="Share" title="Who gets the watts">
              <ShareDonut alloc={allocT} />
            </Panel>
          </Reveal>
          <Reveal i={7} className="sm:col-span-2">
            <Panel eyebrow="Requested vs served" title="Per consumer">
              <ZoneBars req={reqT} alloc={allocT} />
            </Panel>
          </Reveal>
        </div>
      </div>

      <Reveal i={8}>
        <Panel eyebrow="Rolling" title="Power served over time" right={<span>stacked by consumer</span>}>
          <ServedStack trail={trail} height={280} />
        </Panel>
      </Reveal>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Reveal i={9}>
          <EvPanel
            status={s.snap.evStatus}
            powerW={alloc.ev}
            solarSharePct={s.snap.evSolarShare}
            etaMin={active && Number.isFinite(s.snap.evEtaMin) ? s.snap.evEtaMin : null}
            sessionKwh={s.snap.sessionKwh}
            highlight={f === 'ev'}
          />
        </Reveal>
        <Reveal i={10}>
          <Panel eyebrow="E-boda" title="Charging power trend">
            <Sparkline data={evTrend.length > 1 ? evTrend : [0, 0]} color="#f5b301" height={110} min={0} />
            <p className="mt-2 text-[11px] text-[var(--c-muted)]">Flexible charging shifts into the midday surplus and backs off when homes and the clinic need the power.</p>
          </Panel>
        </Reveal>
      </div>
    </div>
  );
}
