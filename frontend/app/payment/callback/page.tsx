'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, CircleAlert, Loader2, Sun } from 'lucide-react';
import { kes, payApi, PayError, STATUS_STYLE, type Payment } from '@/lib/payments';

type View =
  | { kind: 'checking' }
  | { kind: 'paid'; payment: Payment }
  | { kind: 'pending'; payment: Payment }
  | { kind: 'error'; text: string };

/** Paystack redirects here (Test Callback URL) with ?reference=… after hosted checkout. */
function CallbackInner() {
  const params = useSearchParams();
  const reference = params.get('reference') ?? params.get('trxref') ?? '';
  const [view, setView] = useState<View>({ kind: 'checking' });

  useEffect(() => {
    if (!reference) {
      setView({ kind: 'error', text: 'No payment reference in the URL.' });
      return;
    }
    let stop = false;
    void (async () => {
      for (let i = 0; i < 5 && !stop; i++) {
        try {
          const v = await payApi.verify(reference);
          if (v.payment.status === 'paid' || v.payment.status === 'simulated') {
            if (!stop) setView({ kind: 'paid', payment: v.payment });
            return;
          }
          if (v.payment.status === 'failed' || v.payment.status === 'mismatch') {
            if (!stop) setView({ kind: 'error', text: `Payment ${STATUS_STYLE[v.payment.status].label.toLowerCase()}.` });
            return;
          }
          if (!stop) setView({ kind: 'pending', payment: v.payment });
        } catch (e) {
          if (!stop) setView({ kind: 'error', text: e instanceof PayError ? e.message : 'Verification failed.' });
          return;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    })();
    return () => {
      stop = true;
    };
  }, [reference]);

  return (
    <div className="pay-card modal-card w-full max-w-md p-6">
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--c-accent)]/15">
          <Sun size={21} className="text-[var(--c-accent)]" />
        </span>
        <div>
          <h1 className="title-caps text-lg">Solaris Grid AI</h1>
          <p className="text-[11px] text-[var(--c-muted)]">E-boda charging payment · Paystack TEST MODE</p>
        </div>
      </div>

      {view.kind === 'checking' && (
        <p className="flex items-center gap-2 text-sm text-[var(--c-muted)]">
          <Loader2 size={16} className="animate-spin" /> Confirming payment {reference}…
        </p>
      )}
      {view.kind === 'pending' && (
        <p className="flex items-center gap-2 text-sm text-[#f5b301]">
          <Loader2 size={16} className="animate-spin" /> Waiting for Paystack to confirm {reference}…
        </p>
      )}
      {view.kind === 'error' && (
        <p className="flex items-start gap-2 text-sm text-[#ffb3b3]">
          <CircleAlert size={16} className="mt-0.5 shrink-0" /> {view.text}
        </p>
      )}
      {view.kind === 'paid' && (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-base font-semibold text-[var(--c-accent)]">
            <CheckCircle2 size={20} /> Paid ✓ — charging scheduled
          </p>
          <dl className="grid grid-cols-2 gap-y-1.5 rounded-xl border border-[var(--c-accent)]/15 bg-[rgb(var(--fg-rgb)/0.03)] p-3 text-xs">
            <dt className="text-[var(--c-muted)]">Reference</dt>
            <dd className="truncate text-right font-mono">{view.payment.reference}</dd>
            <dt className="text-[var(--c-muted)]">Package</dt>
            <dd className="text-right">{view.payment.package_label} · {view.payment.kwh} kWh</dd>
            <dt className="text-[var(--c-muted)]">Amount</dt>
            <dd className="text-right font-semibold">{kes(view.payment.amount_kes)}</dd>
          </dl>
          <p className="text-[11px] text-[var(--c-muted)]">TEST MODE: no real money moved. Solaris schedules the charge into solar surplus when it can.</p>
        </div>
      )}

      <div className="mt-5 flex gap-2">
        <Link href="/simulation" className="btn-lime flex-1 px-4 py-2.5 text-center text-sm">
          Back to dashboard
        </Link>
        <Link href="/rider" className="btn-ghost px-4 py-2.5 text-sm font-semibold">
          Rider view
        </Link>
      </div>
    </div>
  );
}

export default function PaymentCallbackPage() {
  return (
    <main className="font-body site-bg flex min-h-screen items-center justify-center p-4 text-[var(--c-text)]">
      <Suspense fallback={<p className="text-sm text-[var(--c-muted)]">Loading…</p>}>
        <CallbackInner />
      </Suspense>
    </main>
  );
}
