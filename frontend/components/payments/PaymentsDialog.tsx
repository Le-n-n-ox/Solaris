'use client';

import { useCallback, useEffect, useState } from 'react';
import { Receipt, Wallet, X } from 'lucide-react';
import { ChargeCheckout } from './ChargeCheckout';
import { kes, payApi, STATUS_STYLE, type PaymentList } from '@/lib/payments';

function fmtTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Operator view: recent payments and charging revenue (test mode, doc section 6.2). */
function Ledger({ data }: { data: PaymentList | null }) {
  if (data === null) {
    return <p className="text-xs text-[#9aa7b4]">Payment ledger needs the backend (offline).</p>;
  }
  const t = data.totals;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="text-[11px] text-[#9aa7b4]">Charging revenue (test)</div>
          <div className="font-display text-lg font-bold tabular-nums text-[#3ddc84]">{kes(t.paid_kes)}</div>
          <div className="text-[10px] text-[#9aa7b4]">{t.paid_count} payments · {t.paid_kwh} kWh</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="text-[11px] text-[#9aa7b4]">Simulated (offline demo)</div>
          <div className="font-display text-lg font-bold tabular-nums text-[#c79bff]">{kes(t.simulated_kes)}</div>
          <div className="text-[10px] text-[#9aa7b4]">{t.simulated_count} payments · not real</div>
        </div>
      </div>
      <ul className="flex flex-col gap-1.5">
        {data.payments.length === 0 && <li className="text-xs text-[#9aa7b4]">No payments yet.</li>}
        {data.payments.map((p) => {
          const st = STATUS_STYLE[p.status];
          return (
            <li key={p.reference} className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-1.5 text-xs">
              <span className="w-11 text-[#9aa7b4] tabular-nums">{fmtTime(p.ts_paid ?? p.ts_created)}</span>
              <span className="flex-1 truncate">{p.package_label} · {p.kwh} kWh</span>
              <span className="tabular-nums">{kes(p.amount_kes)}</span>
              <span className="w-[74px] text-right text-[10px] font-semibold" style={{ color: st.color }}>{st.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PaymentsDialog({ open, onClose, onLocalSimulate }: { open: boolean; onClose: () => void; onLocalSimulate: () => void }) {
  const [ledger, setLedger] = useState<PaymentList | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLedger(await payApi.list());
    } catch {
      setLedger(null);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const id = setInterval(() => void refresh(), 4000); // webhook-confirmed payments appear without a click
    return () => clearInterval(id);
  }, [open, refresh]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm lg:p-6" role="dialog" aria-modal="true" aria-label="Pay and charge">
      <div className="slim-scroll max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0d1219] p-4 lg:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display flex items-center gap-2 text-base font-bold lg:text-lg">
            <Wallet size={18} className="text-[#35d3ff]" aria-hidden /> Pay &amp; charge an e-boda
          </h2>
          <button type="button" onClick={onClose} aria-label="Close payments" className="rounded-lg p-1.5 text-[#9aa7b4] hover:bg-white/10 hover:text-white">
            <X size={18} />
          </button>
        </div>
        <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
          <ChargeCheckout onLocalSimulate={onLocalSimulate} onPaid={() => void refresh()} />
          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[#9aa7b4]">
              <Receipt size={14} aria-hidden /> Operator ledger
            </h3>
            <Ledger data={ledger} />
          </div>
        </div>
        <p className="mt-4 text-[11px] leading-relaxed text-[#9aa7b4]">
          Business model (doc §6.2): EV-charging fees. A paid charge is handed to the Solaris optimizer, which
          still decides when and how fast the bike charges: solar surplus first, throttled at the evening peak,
          clinic always protected. Prices are illustrative; the demonstrator is scaled (1 kWh sold = 100 Wh simulated).
        </p>
      </div>
    </div>
  );
}
