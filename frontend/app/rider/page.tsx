'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bike, Leaf, Sun } from 'lucide-react';
import { ChargeCheckout } from '@/components/payments/ChargeCheckout';
import { payApi, type EvStatusResponse } from '@/lib/payments';

const STATE_TEXT: Record<string, { label: string; color: string }> = {
  charging: { label: 'Charging now', color: '#3ddc84' },
  throttled: { label: 'Charging slowly (protecting homes & clinic)', color: '#f5b301' },
  delayed: { label: 'Waiting for solar / off-peak', color: '#ff5d5d' },
  complete: { label: 'Charge complete', color: '#5eead4' },
  idle: { label: 'No bike charging', color: '#8fa597' },
  stopped: { label: 'Stopped', color: '#8fa597' },
};

function fmtHour(h: number): string {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Phone-sized rider page: pay for a charge and watch Solaris schedule it. */
export default function RiderPage() {
  const [ev, setEv] = useState<EvStatusResponse | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const s = await payApi.evStatus();
        if (!stop) {
          setEv(s);
          setOffline(false);
        }
      } catch {
        if (!stop) setOffline(true);
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 2000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  const st = ev ? STATE_TEXT[ev.ev.active ? ev.ev.state : ev.ev.state === 'complete' ? 'complete' : 'idle'] ?? STATE_TEXT.idle : null;
  const pct = ev && ev.ev.session_wh > 0 ? Math.min(100, (ev.ev.delivered_wh / ev.ev.session_wh) * 100) : 0;

  return (
    <main className="font-body site-bg min-h-screen text-white">
      <div className="dashboard-page mx-auto flex w-full max-w-md flex-col gap-4 p-4">
        <header className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#c8f542]/15">
            <Sun size={21} className="text-[#c8f542]" />
          </span>
          <div className="flex-1">
            <h1 className="title-caps text-lg">Solaris e-boda charging</h1>
            <p className="text-[11px] text-[#8fa597]">Rider view · simulation + sandbox payments</p>
          </div>
          <Link href="/simulation" className="btn-ghost px-3 py-1.5 text-xs font-semibold">Dashboard</Link>
        </header>

        <section className="pay-card reveal p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Bike size={16} className="text-[#c8f542]" /> Your bike
            {ev && <span className="ml-auto text-xs font-normal text-[#8fa597] tabular-nums">sim {fmtHour(ev.sim_hour)}</span>}
          </div>
          {offline && <p className="text-xs text-[#8fa597]">Charger status offline. Payments can still be simulated below.</p>}
          {ev && st && (
            <>
              <div className="text-base font-semibold" style={{ color: st.color }}>{st.label}</div>
              {ev.ev.active && (
                <>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#c8f542] to-[#5eead4] transition-all duration-700" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] text-[#8fa597] tabular-nums">
                    <span>{pct.toFixed(0)}% of paid charge</span>
                    <span>{Math.round(ev.ev_w)} W now</span>
                    <span className="flex items-center gap-1"><Leaf size={11} className="text-[#3ddc84]" />{ev.ev.solar_share_pct.toFixed(0)}% solar</span>
                  </div>
                </>
              )}
              {ev.reason && <p className="mt-2 text-[11px] leading-snug text-[#8fa597]">Solaris: {ev.reason}</p>}
            </>
          )}
        </section>

        <section className="pay-card reveal p-4" style={{ ["--i" as string]: 2 }}>
          <h2 className="mb-3 text-sm font-semibold">Pay for a charge</h2>
          <ChargeCheckout compact />
        </section>

        <p className="text-center text-[10px] text-[#8fa597]/70">
          Prices are illustrative. All figures are simulation outputs. Sandbox payments only (M-Pesa prompts via the Safaricom Daraja sandbox).
        </p>
      </div>
    </main>
  );
}
