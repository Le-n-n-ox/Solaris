'use client';

import { useMemo } from 'react';
import { BatteryCharging, Gauge as GaugeIcon, Sun, Zap } from 'lucide-react';
import { useSolarisContext } from '@/components/SolarisProvider';
import { useTrail } from '@/components/SimTrail';
import { useThrottled } from '@/lib/useThrottled';
import { PowerFlow } from '@/components/viz/PowerFlow';
import { SunArc } from '@/components/viz/SunArc';
import { BatteryTank } from '@/components/viz/BatteryTank';
import { StatTile } from '@/components/viz/StatTile';
import { Panel } from '@/components/viz/Panel';
import { Reveal } from '@/components/viz/Reveal';
import { DayChart, ServedStack, SolarSoc } from '@/components/viz/Charts';

/** Page 2: where the power comes from and where it goes. */
export default function EnergyPage(): React.JSX.Element {
  const s = useSolarisContext();
  const trail = useTrail();
  const { snap } = s;
  const a = snap.alloc;
  const load = a.clinic + a.homes + a.shops + a.ev;
  const net = a.dischargeW > 1 ? -a.dischargeW : a.batteryCharge;

  const history = useThrottled(s.history, 1500);
  const slow = useThrottled({ h: snap.timeHrs, solar: snap.solarW, soc: snap.soc, net }, 1000);
  const last = (k: 'solar' | 'soc' | 'load'): number[] => trail.slice(-40).map((p) => p[k]);
  const solarTrend = useMemo(() => last('solar'), [trail]); // eslint-disable-line react-hooks/exhaustive-deps
  const socTrend = useMemo(() => last('soc'), [trail]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadTrend = useMemo(() => last('load'), [trail]); // eslint-disable-line react-hooks/exhaustive-deps
  const cover = snap.solarW <= 0 ? 0 : Math.min(100, (snap.solarW / Math.max(1, load)) * 100);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Reveal i={0}>
          <StatTile icon={<Sun size={14} aria-hidden />} label="Solar now" value={snap.solarW} unit="W" color="#f5b301" trend={solarTrend} />
        </Reveal>
        <Reveal i={1}>
          <StatTile icon={<BatteryCharging size={14} aria-hidden />} label="Battery" value={snap.soc} unit="% SOC" color="#3ddc84" hint={net >= 0 ? `charging ${Math.round(net)} W` : `discharging ${Math.round(-net)} W`} trend={socTrend} />
        </Reveal>
        <Reveal i={2}>
          <StatTile icon={<Zap size={14} aria-hidden />} label="Community load" value={load} unit="W" color="#35d3ff" trend={loadTrend} />
        </Reveal>
        <Reveal i={3}>
          <StatTile icon={<GaugeIcon size={14} aria-hidden />} label="Solar covers load" value={cover} unit="%" color="var(--c-accent)" hint={cover >= 100 ? 'surplus: charging battery / EV' : 'battery fills the gap'} />
        </Reveal>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <Reveal i={4}>
          <Panel eyebrow="Live" title="Power flow" right={<span>wire thickness = watts</span>} className="h-full">
            <PowerFlow solarW={snap.solarW} alloc={a} soc={snap.soc} />
          </Panel>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <Reveal i={5}>
            <Panel eyebrow="Generation" title="Sun path">
              <SunArc timeHrs={slow.h} solarW={slow.solar} />
            </Panel>
          </Reveal>
          <Reveal i={6}>
            <Panel eyebrow="Storage" title="Battery">
              <BatteryTank soc={slow.soc} netW={slow.net} />
            </Panel>
          </Reveal>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Reveal i={7}>
          <Panel eyebrow="Rolling" title="Where the power goes" right={<span>stacked by consumer</span>}>
            <ServedStack trail={trail} />
          </Panel>
        </Reveal>
        <Reveal i={8}>
          <Panel eyebrow="Rolling" title="Solar & battery" right={<span>SOC on right axis</span>}>
            <SolarSoc trail={trail} />
          </Panel>
        </Reveal>
      </div>

      <Reveal i={9}>
        <Panel eyebrow="24 hours" title="Solar vs community load" right={<span>simulated day</span>}>
          <DayChart history={history} nowH={slow.h} />
        </Panel>
      </Reveal>
    </div>
  );
}
