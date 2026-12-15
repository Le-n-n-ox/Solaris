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
    return <p className="text-xs text-[var(--c-muted)]">Payment ledger needs the backend (offline).</p>;
  }
  const t = data.totals;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-[var(--c-accent)]/15 bg-[rgb(var(--fg-rgb)/0.03)] p-3">
          <div className="text-[11px] text-[var(--c-muted)]">Charging revenue (test)</div>
          <div className="font-display text-lg font-bold tabular-nums text-[var(--c-accent)]">{kes(t.paid_kes)}</div>
          <div className="text-[10px] text-[var(--c-muted)]">{t.paid_count} payments · {t.paid_kwh} kWh</div>
        </div>
        <div className="rounded-xl border border-[var(--c-accent)]/15 bg-[rgb(var(--fg-rgb)/0.03)] p-3">
          <div className="text-[11px] text-[var(--c-muted)]">Simulated (offline demo)</div>
          <div className="font-display text-lg font-bold tabular-nums text-[var(--c-accent2)]">{kes(t.simulated_kes)}</div>
          <div className="text-[10px] text-[var(--c-muted)]">{t.simulated_count} payments · not real</div>
        </div>
      </div>
      <ul className="flex flex-col gap-1.5">
        {data.payments.length === 0 && <li className="text-xs text-[var(--c-muted)]">No payments yet.</li>}
        {data.payments.map((p) => {
          const st = STATUS_STYLE[p.status];
          return (
            <li key={p.reference} className="flex items-center gap-2 rounded-lg border border-[rgb(var(--fg-rgb)/0.05)] bg-[rgb(var(--fg-rgb)/0.02)] px-2.5 py-1.5 text-xs">
              <span className="w-11 text-[var(--c-muted)] tabular-nums">{fmtTime(p.ts_paid ?? p.ts_created)}</span>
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
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[var(--c-bg)]/80 p-3 backdrop-blur-md lg:p-6" role="dialog" aria-modal="true" aria-label="Pay and charge" onClick={onClose}>
      <div className="modal-card pay-card slim-scroll max-h-full w-full max-w-3xl overflow-y-auto p-5 lg:p-8" onClick={(e) => e.stopPropagation()}>
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <div className="eyebrow-lime mb-2">E-boda charging · sandbox</div>
            <h2 className="title-caps flex items-center gap-3 text-2xl lg:text-3xl">
              <Wallet size={26} className="text-[var(--c-accent)]" aria-hidden /> Pay &amp; charge
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--c-muted)]">
              Pick a package and pay. Solaris then decides when and how fast the bike charges.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close payments" className="btn-ghost shrink-0 p-2">
            <X size={18} />
          </button>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
          <ChargeCheckout onLocalSimulate={onLocalSimulate} onPaid={() => void refresh()} />
          <div className="rounded-2xl border border-[var(--c-accent)]/12 bg-[rgb(var(--fg-rgb)/0.04)] p-4">
            <h3 className="eyebrow-lime mb-3 flex items-center gap-1.5">
              <Receipt size={13} aria-hidden /> Operator ledger
            </h3>
            <Ledger data={ledger} />
          </div>
        </div>
        <p className="mt-6 border-t border-[var(--c-accent)]/10 pt-4 text-[11px] leading-relaxed text-[var(--c-muted)]">
          Business model (doc §6.2): EV-charging fees. A paid charge is handed to the Solaris optimizer, which
          still decides when and how fast the bike charges: solar surplus first, throttled at the evening peak,
          clinic always protected. Prices are illustrative; the demonstrator is scaled (1 kWh sold = 100 Wh simulated).
        </p>
      </div>
    </div>
  );
}
