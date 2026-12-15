'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, CreditCard, FlaskConical, Leaf, Loader2, Moon, PlugZap, Smartphone } from 'lucide-react';
import {
  kes,
  openPaystackPopup,
  payApi,
  PayError,
  STATUS_STYLE,
  type PayConfig,
  type Payment,
} from '@/lib/payments';

/** Prices used only when the backend itself is unreachable (offline demo). Illustrative. */
const OFFLINE_PACKAGES = [
  { id: 'topup', label: 'Top-up', kwh: 1, blurb: 'Quick top-up between trips' },
  { id: 'full', label: 'Full charge', kwh: 3, blurb: 'A full e-boda battery' },
];
const OFFLINE_PER_KWH = 40;

type Phase =
  | { kind: 'idle' }
  | { kind: 'working'; text: string }
  | { kind: 'done'; payment: Payment; local?: boolean }
  | { kind: 'error'; text: string; offline: boolean };

export interface ChargeCheckoutProps {
  /** Called when the backend is unreachable and the user runs the offline simulated payment. */
  onLocalSimulate?: () => void;
  /** Called after any successful (or simulated) payment, e.g. to refresh a ledger. */
  onPaid?: (p: Payment) => void;
  compact?: boolean;
}

export function ChargeCheckout({ onLocalSimulate, onPaid, compact }: ChargeCheckoutProps) {
  const [cfg, setCfg] = useState<PayConfig | null>(null);
  const [backendDown, setBackendDown] = useState(false);
  const [pkg, setPkg] = useState('topup');
  const [email, setEmail] = useState('rider@solaris-demo.test');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });

  const loadConfig = useCallback(async () => {
    try {
      setCfg(await payApi.config());
      setBackendDown(false);
    } catch {
      setBackendDown(true);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
    const id = setInterval(() => void loadConfig(), 10000); // price follows the simulated clock
    return () => clearInterval(id);
  }, [loadConfig]);

  const finish = useCallback(
    (payment: Payment, local = false) => {
      setPhase({ kind: 'done', payment, local });
      onPaid?.(payment);
    },
    [onPaid],
  );

  const verify = useCallback(
    async (reference: string) => {
      setPhase({ kind: 'working', text: 'Confirming payment with Paystack…' });
      // Paystack can take a moment to settle; retry briefly.
      for (let i = 0; i < 4; i++) {
        try {
          const v = await payApi.verify(reference);
          if (v.payment.status === 'paid') return finish(v.payment);
          if (v.payment.status === 'failed') {
            return setPhase({ kind: 'error', text: 'Paystack reports the payment failed.', offline: false });
          }
        } catch (e) {
          const err = e instanceof PayError ? e : new PayError('Verification failed.', false);
          return setPhase({ kind: 'error', text: err.message, offline: err.offline });
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      setPhase({ kind: 'error', text: 'Payment not confirmed yet. The webhook will start charging when Paystack confirms it.', offline: false });
    },
    [finish],
  );

  const pay = useCallback(async () => {
    setPhase({ kind: 'working', text: 'Starting secure Paystack checkout…' });
    try {
      const init = await payApi.initialize(pkg, email);
      if (!init.access_code) throw new PayError('Paystack did not return an access code.', false);
      setPhase({ kind: 'working', text: 'Complete the payment in the Paystack window…' });
      const out = await openPaystackPopup(init.access_code);
      if (out.kind === 'success') return verify(out.reference || init.reference);
      if (out.kind === 'cancel') return setPhase({ kind: 'idle' });
      // Popup could not load: fall back to Paystack's hosted page + callback URL.
      if (init.authorization_url) {
        setPhase({ kind: 'working', text: 'Opening Paystack checkout page…' });
        window.location.href = init.authorization_url;
        return;
      }
      setPhase({ kind: 'error', text: out.message, offline: false });
    } catch (e) {
      const err = e instanceof PayError ? e : new PayError('Payment failed.', false);
      setPhase({ kind: 'error', text: err.message, offline: err.offline });
    }
  }, [pkg, email, verify]);

  const simulate = useCallback(async () => {
    setPhase({ kind: 'working', text: 'Recording simulated payment…' });
    try {
      const r = await payApi.simulate(pkg, email);
      finish(r.payment);
    } catch (e) {
      if (!(e instanceof PayError) || !e.offline) {
        setPhase({ kind: 'error', text: e instanceof Error ? e.message : 'Simulation failed.', offline: false });
        return;
      }
      // Backend unreachable too: simulate locally in the browser engine.
      const p = OFFLINE_PACKAGES.find((x) => x.id === pkg) ?? OFFLINE_PACKAGES[0];
      onLocalSimulate?.();
      finish(
        {
          reference: `SIM-LOCAL-${Date.now().toString(36)}`,
          ts_created: Date.now() / 1000,
          ts_paid: Date.now() / 1000,
          package_id: p.id,
          package_label: p.label,
          kwh: p.kwh,
          amount_kes: p.kwh * OFFLINE_PER_KWH,
          currency: 'KES',
          status: 'simulated',
          mode: 'simulated',
          channel: 'simulated',
          fulfilled_by: 'browser',
        },
        true,
      );
    }
  }, [pkg, email, finish, onLocalSimulate]);

  const packages =
    cfg?.packages ?? OFFLINE_PACKAGES.map((p) => ({ ...p, amount_kes: p.kwh * OFFLINE_PER_KWH }));
  const selected = packages.find((p) => p.id === pkg) ?? packages[0];
  const liveKeys = cfg?.mode === 'live';
  const canPay = cfg?.enabled === true && !backendDown;
  const busy = phase.kind === 'working';
  const rec = cfg?.recommendation;
  const showSimulate = !canPay || (phase.kind === 'error' && phase.offline);

  if (phase.kind === 'done') {
    const p = phase.payment;
    const st = STATUS_STYLE[p.status];
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 size={22} color={st.color} aria-hidden />
          <div>
            <div className="font-display text-base font-semibold">
              {p.status === 'simulated' ? 'Simulated payment recorded' : 'Paid ✓ — charging scheduled'}
            </div>
            <div className="text-xs text-[#9aa7b4]">
              Solaris now decides when and how fast the e-boda charges. Watch it ride in.
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
          <dt className="text-[#9aa7b4]">Reference</dt>
          <dd className="truncate text-right font-mono">{p.reference}</dd>
          <dt className="text-[#9aa7b4]">Package</dt>
          <dd className="text-right">{p.package_label} · {p.kwh} kWh</dd>
          <dt className="text-[#9aa7b4]">Amount</dt>
          <dd className="text-right font-semibold">{kes(p.amount_kes)}</dd>
          <dt className="text-[#9aa7b4]">Status</dt>
          <dd className="text-right font-semibold" style={{ color: st.color }}>{st.label}</dd>
          {p.channel && (
            <>
              <dt className="text-[#9aa7b4]">Channel</dt>
              <dd className="text-right capitalize">{p.channel.replace('_', ' ')}</dd>
            </>
          )}
        </dl>
        <p className="text-[11px] text-[#9aa7b4]">
          {p.status === 'simulated'
            ? 'Simulated: no payment provider was contacted and no money moved.'
            : 'Paystack TEST MODE: no real money moved.'}
          {phase.local ? ' Offline browser simulation.' : ''}
        </p>
        <button
          type="button"
          onClick={() => setPhase({ kind: 'idle' })}
          className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-[#9aa7b4] hover:text-white"
        >
          New charge
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-md border border-[#c79bff]/50 bg-[#c79bff]/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#c79bff]">
          TEST MODE — NO REAL MONEY
        </span>
        {cfg && (
          <span
            className="flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold"
            style={{
              color: cfg.tariff === 'solar' ? '#f5b301' : '#9aa7b4',
              borderColor: cfg.tariff === 'solar' ? '#f5b30155' : 'rgba(255,255,255,0.15)',
            }}
          >
            {cfg.tariff === 'solar' ? <Leaf size={11} aria-hidden /> : <Moon size={11} aria-hidden />}
            {cfg.tariff === 'solar' ? 'Solar-hour price' : 'Standard price'} · {kes(cfg.price_per_kwh_kes)}/kWh
          </span>
        )}
      </div>

      {rec && (
        <div
          className="rounded-xl border px-3 py-2 text-xs leading-snug"
          style={{
            borderColor: rec.kind === 'solar' ? '#3ddc8455' : rec.kind === 'peak' ? '#f5b30155' : 'rgba(255,255,255,0.1)',
            background: rec.kind === 'solar' ? '#3ddc8412' : rec.kind === 'peak' ? '#f5b30112' : 'rgba(255,255,255,0.03)',
          }}
        >
          <span className="font-semibold">Solaris recommends: </span>
          {rec.text}
        </div>
      )}

      <div className={`grid gap-2 ${compact ? 'grid-cols-1' : 'grid-cols-2'}`} role="radiogroup" aria-label="Charging package">
        {packages.map((p) => {
          const on = p.id === pkg;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPkg(p.id)}
              className="rounded-xl border p-3 text-left transition-colors"
              style={{
                borderColor: on ? '#35d3ff' : 'rgba(255,255,255,0.1)',
                background: on ? 'rgba(53,211,255,0.08)' : 'rgba(255,255,255,0.03)',
              }}
            >
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <PlugZap size={14} color="#35d3ff" aria-hidden /> {p.label}
              </div>
              <div className="font-display mt-1 text-lg font-bold tabular-nums">{kes(p.amount_kes)}</div>
              <div className="text-[11px] text-[#9aa7b4]">{p.kwh} kWh · {p.blurb}</div>
            </button>
          );
        })}
      </div>

      <label className="flex flex-col gap-1 text-[11px] text-[#9aa7b4]">
        Rider email (Paystack receipt)
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-[#35d3ff]"
        />
      </label>

      {phase.kind === 'error' && (
        <div className="flex items-start gap-2 rounded-xl border border-[#ff5d5d]/40 bg-[#ff5d5d]/10 px-3 py-2 text-xs text-[#ffb3b3]">
          <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {phase.text}
        </div>
      )}
      {liveKeys && (
        <div className="rounded-xl border border-[#ff5d5d]/40 bg-[#ff5d5d]/10 px-3 py-2 text-xs text-[#ffb3b3]">
          Live Paystack keys detected — real payments are disabled in this demo. Use test keys.
        </div>
      )}
      {backendDown && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-[#9aa7b4]">
          Payment service offline — use the simulated payment for the demo.
        </div>
      )}

      {canPay && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void pay()}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#35d3ff] px-4 py-3 text-sm font-bold text-[#05222b] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <CreditCard size={16} aria-hidden />}
          {busy && phase.kind === 'working' ? phase.text : `Pay ${kes(selected.amount_kes)} with Paystack`}
        </button>
      )}
      {canPay && !busy && (
        <p className="flex items-center justify-center gap-1.5 text-[10px] text-[#9aa7b4]">
          <Smartphone size={11} aria-hidden /> Card or M-Pesa · secured by Paystack (test)
        </p>
      )}
      {showSimulate && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void simulate()}
          className="flex items-center justify-center gap-2 rounded-xl border border-[#c79bff]/50 bg-[#c79bff]/10 px-4 py-2.5 text-xs font-semibold text-[#c79bff] hover:bg-[#c79bff]/20 disabled:opacity-60"
        >
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <FlaskConical size={14} aria-hidden />}
          Simulate payment (offline demo)
        </button>
      )}
    </div>
  );
}
