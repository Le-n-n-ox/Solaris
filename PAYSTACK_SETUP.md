# Paystack setup (test mode)

E-boda riders pay for a charge through Paystack. Once the payment is confirmed, the Solaris optimizer schedules the charge in the simulation: solar surplus first, throttled at the evening peak, and the clinic always protected. This covers the EV-charging fees in the doc's business model (§6.2).

**TEST MODE ONLY.** If the server finds live keys (`sk_live_`), it refuses to start any payment.

## 1. Paste these into Paystack

Go to Paystack Dashboard → **Settings → API Keys & Webhooks**, make sure the **Test** keys tab is selected, then:

| Field | Value |
|---|---|
| **Test Callback URL** | `https://barometer-swerve-yearly.ngrok-free.dev/payment/callback` |
| **Test Webhook URL** | `https://barometer-swerve-yearly.ngrok-free.dev/api/pay/webhook` |

Click **Save changes**.

- **This ngrok address is fixed.** It was verified on 2026-12-15 by restarting the tunnel and getting the same URL. You only need to paste it once.
- **Callback URL:** where Paystack sends the rider's browser after hosted checkout. The page confirms the payment and shows a receipt.
- **Webhook URL:** where Paystack's servers confirm the payment directly, even if the rider closes the browser. Every request must carry a valid `x-paystack-signature` (HMAC-SHA512 of the raw body, using the secret key); anything else gets 401.
- **Each transaction also sends its own `callback_url`.** It uses the tunnel when ngrok is running and `http://localhost:3000/payment/callback` when it isn't, so the in-dashboard popup works on the laptop even without the tunnel.

## 2. Keys (`.env` in the project root, never committed)

```text
PAYSTACK_SECRET_KEY=sk_test_...   # backend only
PAYSTACK_PUBLIC_KEY=pk_test_...   # the only key the browser may see
PUBLIC_BASE_URL=                  # optional; the backend auto-detects a running ngrok tunnel
```

The backend reads `.env` on every payment call, so adding or changing keys needs no restart. If your variables have different names, any variable containing both `PAYSTACK` and `SECRET` (or `PUBLIC`) is picked up.

## 3. Run the demo with payments

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1 -Public
```

This starts the backend, the frontend and an ngrok tunnel to port 3000, then prints both Paystack URLs and the rider-page URL. Keep the ngrok window open during the demo.

- **Dashboard:** press **C**, click **Pay & charge** in the header, or use the button in the EV panel.
- **Rider page:** open `/rider`. On a phone, use `https://barometer-swerve-yearly.ngrok-free.dev/rider`. On a free ngrok plan, the first visit from a browser shows an ngrok warning page; click **Visit Site**.

## 4. Test payment details (from paystack.com/docs/payments/test-payments)

| Method | Details |
|---|---|
| Card, no validation (easiest) | `4084 0840 8408 4081`, any future expiry (e.g. 12/30), CVV `408` |
| Card with PIN + OTP | `5060 6666 6666 6666 666`, CVV `123`, PIN `1234`, OTP `123456` |
| M-Pesa (mobile money) | `+254 710 000 000`, no PIN/OTP |
| Declined card (to show failure) | `4084 0800 0000 5408`, CVV `001` |

## 5. How it works

```
Rider picks package → POST /api/pay/initialize ──► FastAPI /payments/initialize
   (price computed on the server)                     └─► Paystack /transaction/initialize
Paystack popup (access_code) ── success ──► GET /api/pay/verify/{ref} ──► Paystack /transaction/verify
   └─ popup blocked? → hosted checkout → Test Callback URL /payment/callback?reference=… → verify
Paystack ── signed POST ──► Test Webhook URL /api/pay/webhook  (HMAC-SHA512 checked)
verify / webhook ──► fulfil()  (idempotent: one payment = one charge, never two)
                       └─► simulated EV session → bike rides in, optimizer schedules it
```

**The same Next.js proxy handles every call.** `next.config.ts` rewrites `/api/pay/*` to FastAPI `/payments/*` and streams the raw body unchanged, so one tunnel serves the dashboard, `/rider`, the callback page and the webhook.

**Before fulfilling, the server checks that:**
- the status is `success`
- the amount matches what it stored, in subunits (KES × 100)
- the currency is `KES`

Mismatches are marked `Rejected` and never start a charge.

**Pricing (illustrative):**
- solar hours (10:00–15:00 simulated): KES 25 per kWh
- otherwise: KES 40 per kWh
- packages: 1 kWh top-up, 3 kWh full charge

The demonstrator is scaled, so 1 kWh sold = 100 Wh simulated.

## 6. Offline fallback (no internet at the venue)

When Paystack or the backend can't be reached, the dialog shows **Simulate payment (offline demo)**.
- **Backend up:** it records a `SIM-…` payment, labelled *Simulated*, that never counts as revenue.
- **Backend down:** it simulates the charge in the browser.

Either way the bike still rides in and charges, and the UI never claims money moved.

## 7. Verification done (2026-12-15)

- **Backend pytest (15 payment tests):** signature required (missing or wrong → 401); duplicate webhook, webhook then verify, and verify then webhook each fulfil exactly once; amount mismatch rejected on both paths; price computed on the server; live keys refused; simulated payments labelled; no secret in any response.
- **Through the Next.js proxy and the public ngrok URL:** a signed `charge.success` was accepted and started a charge, a duplicate was ignored, and a tampered body got 401.
- **Browser (Playwright, `frontend/scripts/verify-payments.mjs`):** pay dialog, rider page and callback page render with no console errors. Screenshots are in `docs/screenshots/10-…12-…`.
- **Not yet run when this was written: a real Paystack test transaction.** The Paystack keys were not in `.env` yet. After adding them, follow §3 and §4 once to confirm.

## 8. Known issues

- **The checkout popup is loaded from Paystack's servers,** so real (test) payments need internet. The simulate button covers offline demos.
- **ngrok free tier:** first-time browser visitors see ngrok's warning page. Webhooks are not affected, because Paystack is not a browser.
- **Payments are stored in `backend/data/solaris.db`** (git-ignored). To clear the ledger, delete the rows or the file.
