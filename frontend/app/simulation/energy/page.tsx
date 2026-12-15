'use client';

import { BatteryCharging, Sun } from 'lucide-react';
import { useSolarisContext } from '@/components/SolarisProvider';
import { LiveEnergy } from '@/components/panels/LiveEnergy';
import { Gauge } from '@/components/viz/Gauge';
import { PowerFlow } from '@/components/viz/PowerFlow';
import { Reveal } from '@/components/viz/Reveal';

/** Page 2: where the power comes from and where it goes. */
export default function EnergyPage(): React.JSX.Element {
  const s = useSolarisContext();
  const batt = s.snap.alloc.dischargeW > 1 ? -s.snap.alloc.dischargeW : s.snap.alloc.batteryCharge;
  const focus = s.focusKey === 'battery' || s.focusKey === 'solar' ? s.focusKey : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Reveal i={0}>
          <section className="panel-surface rounded-2xl p-4 sm:p-5">
            <h2 className="font-display mb-1 text-base font-semibold text-[#e9f3e4]">Live power flow</h2>
            <p className="font-body mb-3 text-xs text-[#8fa597]">Thicker, faster lines mean more watts. The battery line reverses when it discharges.</p>
            <PowerFlow solarW={s.snap.solarW} alloc={s.snap.alloc} soc={s.snap.soc} />
          </section>
        </Reveal>
        <Reveal i={1}>
          <section className="panel-surface flex h-full flex-col items-center justify-around gap-5 rounded-2xl p-5">
            <Gauge value={s.snap.soc} color="#3ddc84" label="Battery SOC" sub={batt >= 0 ? `charging ${Math.round(batt)} W` : `discharging ${Math.round(-batt)} W`} />
            <Gauge value={(s.snap.solarW / 800) * 100} color="#f5b301" label="Solar output" sub={`${Math.round(s.snap.solarW)} W of ~800 W peak`} />
            <p className="font-body flex items-center gap-1.5 text-[11px] text-[#8fa597]">
              <Sun size={12} aria-hidden /> <BatteryCharging size={12} aria-hidden /> Simulation values
            </p>
          </section>
        </Reveal>
      </div>
      <Reveal i={2}>
        <LiveEnergy solarW={s.snap.solarW} soc={s.snap.soc} alloc={s.snap.alloc} req={s.snap.req} history={s.history} highlight={focus} />
      </Reveal>
    </div>
  );
}
