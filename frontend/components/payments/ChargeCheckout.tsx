'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, CreditCard, FlaskConical, Leaf, Loader2, Moon, PhoneCall, PlugZap, Smartphone } from 'lucide-react';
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

/** True for inputs like "0712 345 678" or "+254712345678" typed into the email box. */
const looksLikePhone = (v: string): boolean => !v.includes('@') && v.replace(/\D/g, '').length >= 9;

type Phase =
  | { kind: 'idle' }
  | { kind: 'working'; text: string }
  | { kind: 'waiting'; reference: string; phone: string; text: string; until: number }
  | { kind: 'done'; payment: Payment; local?: boolean }
  | { kind: 'error'; text: string; offline: boolean; sandboxNumber?: boolean };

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
  const [email, setEmail] = useState('rider@example.com');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [method, setMethod] = useState<'mpesa' | 'card'>('mpesa');
  const [phone, setPhone] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const pollToken = useRef(0);

  // Countdown tick while an M-Pesa prompt is open.
  useEffect(() => {
    if (phase.kind !== 'waiting') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [phase.kind]);
  useEffect(() => () => {
    pollToken.current++; // stop polling on unmount
  }, []);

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

  /** M-Pesa STK push: Paystack sends the PIN prompt to the rider's phone; we wait for approval. */
  const payMpesa = useCallback(async () => {
    const token = ++pollToken.current;
    setPhase({ kind: 'working', text: 'Sending M-Pesa prompt…' });
    try {
      const r = await payApi.mpesa(pkg, phone, email);
      if (r.payment.status === 'paid') return finish(r.payment);
      const until = Date.now() + r.timeout_s * 1000;
      setNow(Date.now());
      setPhase({ kind: 'waiting', reference: r.reference, phone: r.phone, text: r.display_text, until });
      // Paystack confirms via the signed webhook (which starts charging) and verify; poll both through verify.
      while (pollToken.current === token && Date.now() < until + 15000) {
        await new Promise((res) => setTimeout(res, 3000));
        if (pollToken.current !== token) return;
        try {
          const v = await payApi.verify(r.reference);
          if (v.payment.status === 'paid') return finish(v.payment);
          if (v.payment.status === 'failed' || v.payment.status === 'mismatch') {
            return setPhase({ kind: 'error', text: v.message ? `M-Pesa: ${v.message}` : 'The M-Pesa payment was not completed.', offline: false });
          }
        } catch {
          /* transient: keep waiting until the timeout */
        }
      }
      if (pollToken.current === token) {
        setPhase({ kind: 'error', text: 'No approval in time. If the rider approved late, the charge starts automatically once the payment is confirmed.', offline: false });
      }
    } catch (e) {
      const err = e instanceof PayError ? e : new PayError('M-Pesa request failed.', false);
      setPhase({ kind: 'error', text: err.message, offline: err.offline, sandboxNumber: err.sandboxNumberRequired });
    }
  }, [pkg, phone, email, finish]);

  const cancelWaiting = useCallback(() => {
    pollToken.current++;
    setPhase({ kind: 'idle' });
  }, []);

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
  const mpesaOn = !backendDown && (cfg?.mpesa_enabled ?? cfg?.enabled === true);
  const cardOn = !backendDown && (cfg?.card_enabled ?? cfg?.enabled === true);
  const paystackOn = cfg?.paystack_enabled ?? cfg?.enabled === true;
  const canPay = mpesaOn || cardOn;
  // Only offer the method(s) that are configured (Daraja-only => M-Pesa only).
  const m: 'mpesa' | 'card' = method === 'card' && !cardOn ? 'mpesa' : method === 'mpesa' && !mpesaOn ? 'card' : method;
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
          {p.provider === 'daraja' && p.note && (
            <>
              <dt className="text-[#9aa7b4]">M-Pesa</dt>
              <dd className="text-right">{p.note}</dd>
            </>
          )}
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
            : p.provider === 'daraja'
              ? 'Safaricom Daraja SANDBOX: test environment, sandbox amount only.'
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

  if (phase.kind === 'waiting') {
    const left = Math.max(0, Math.ceil((phase.until - now) / 1000));
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-[#3ddc84]/40 bg-[#3ddc84]/[0.06] p-5 text-center">
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#3ddc84]/15">
          <span className="absolute inset-0 animate-ping rounded-full bg-[#3ddc84]/20" aria-hidden />
          <PhoneCall size={26} className="text-[#3ddc84]" aria-hidden />
        </span>
        <div className="font-display text-base font-semibold">M-Pesa prompt sent to {phase.phone}</div>
        <p className="text-xs leading-snug text-[#9aa7b4]">{phase.text}</p>
        <div className="flex items-center gap-2 text-xs text-[#9aa7b4] tabular-nums">
          <Loader2 size={13} className="animate-spin" aria-hidden /> Waiting for approval · {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </div>
        <p className="text-[10px] text-[#9aa7b4]/80">Ref {phase.reference} · sandbox / test mode</p>
        <button type="button" onClick={cancelWaiting} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-[#9aa7b4] hover:text-white">
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-md border border-[#c79bff]/50 bg-[#c79bff]/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#c79bff]">
          {cardOn || !mpesaOn ? 'TEST MODE — NO REAL MONEY' : `SAFARICOM SANDBOX · KES ${cfg?.daraja_sandbox_amount ?? 1} PROMPTS`}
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

      {mpesaOn && cardOn && (
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/20 p-1" role="tablist" aria-label="Payment method">
          {([
            ['mpesa', 'M-Pesa prompt', <PhoneCall key="i" size={13} aria-hidden />],
            ['card', 'Card / checkout', <CreditCard key="i" size={13} aria-hidden />],
          ] as const).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={m === id}
              onClick={() => setMethod(id)}
              className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors"
              style={{
                background: m === id ? (id === 'mpesa' ? '#3ddc84' : '#35d3ff') : 'transparent',
                color: m === id ? '#05222b' : '#9aa7b4',
              }}
            >
              {icon} {label}
            </button>
          ))}
        </div>
      )}

      {mpesaOn && m === 'mpesa' && (
        <label className="flex flex-col gap-1 text-[11px] text-[#9aa7b4]">
          M-Pesa phone number
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0712 345 678"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-base tracking-wide text-white outline-none focus:border-[#3ddc84]"
          />
          <span className="text-[10px] leading-snug text-[#9aa7b4]/80">
            {cfg?.mpesa_provider === 'daraja' ? (
              <>
                Safaricom Daraja sandbox: sends a <b>real PIN prompt</b> to this phone for KES {cfg.daraja_sandbox_amount ?? 1} (sandbox amount). Approve within about a minute.
                {paystackOn && (
                  <>
                    {' '}No-prompt option: <button type="button" className="underline" onClick={() => setPhone('0710 000 000')}>0710 000 000</button> (Paystack test, approves instantly).
                  </>
                )}
              </>
            ) : (
              <>
                Sandbox: Paystack&apos;s test number <button type="button" className="underline" onClick={() => setPhone('0710 000 000')}>0710 000 000</button> approves instantly.
              </>
            )}
          </span>
        </label>
      )}

      {((cardOn && m === 'card') || !canPay) && (
        <label className="flex flex-col gap-1 text-[11px] text-[#9aa7b4]">
          Rider email (Paystack receipt)
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-[#35d3ff]"
          />
          {mpesaOn && looksLikePhone(email) && (
            <span className="text-[11px] text-[#f5b301]">
              That looks like a phone number.{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  setPhone(email);
                  setEmail('rider@example.com');
                  setMethod('mpesa');
                }}
              >
                Send an M-Pesa prompt to it instead
              </button>
            </span>
          )}
        </label>
      )}

      {phase.kind === 'error' && !phase.sandboxNumber && (
        <div className="flex items-start gap-2 rounded-xl border border-[#ff5d5d]/40 bg-[#ff5d5d]/10 px-3 py-2 text-xs text-[#ffb3b3]">
          <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {phase.text}
        </div>
      )}
      {phase.kind === 'error' && phase.sandboxNumber && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#f5b301]/40 bg-[#f5b301]/10 px-3 py-2.5 text-xs text-[#ffe3a3]">
          <div className="flex items-start gap-2">
            <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {phase.text}
          </div>
          <button
            type="button"
            onClick={() => {
              setPhone('0710 000 000');
              setPhase({ kind: 'idle' });
            }}
            className="self-start rounded-lg bg-[#f5b301] px-3 py-1.5 text-xs font-bold text-[#2a1d00]"
          >
            Use 0710 000 000
          </button>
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

      {mpesaOn && m === 'mpesa' && (
        <button
          type="button"
          disabled={busy || phone.replace(/\D/g, '').length < 9}
          onClick={() => void payMpesa()}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#3ddc84] px-4 py-3 text-sm font-bold text-[#04210f] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <PhoneCall size={16} aria-hidden />}
          {busy && phase.kind === 'working' ? phase.text : cfg?.mpesa_provider === 'daraja' ? `Send M-Pesa prompt · KES ${cfg.daraja_sandbox_amount ?? 1} (sandbox)` : `Send M-Pesa prompt · ${kes(selected.amount_kes)}`}
        </button>
      )}
      {cardOn && m === 'card' && (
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
          <Smartphone size={11} aria-hidden />{' '}
          {cardOn ? 'Card or M-Pesa · secured by Paystack (test)' : 'M-Pesa · Safaricom Daraja sandbox'}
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
