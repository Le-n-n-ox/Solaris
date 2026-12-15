# Payments setup: Safaricom Daraja (M-Pesa) + optional Paystack (cards)

> **Current setup: Daraja only.** With only the `DARAJA_*` keys in `.env` (no `PAYSTACK_*` keys), the app offers just the **M-Pesa prompt**: a real PIN prompt from the Safaricom Daraja sandbox for KES 1 (see §2b).
> - The card tab, the email box and all Paystack wording are hidden.
> - Paystack's test number `0710 000 000` is refused, because on Daraja it could be a stranger's phone.
> - If Safaricom's sandbox is busy, **Simulate payment** is offered instead.
>
> To bring cards back, add `PAYSTACK_SECRET_KEY` and `PAYSTACK_PUBLIC_KEY`. Everything below about Paystack then applies again.


E-boda riders pay for a charge through Paystack. Once the payment is confirmed, the Solaris optimizer schedules the charge in the simulation: solar surplus first, throttled at the evening peak, and the clinic always protected. This covers the EV-charging fees in the doc's business model (§6.2).

**TEST MODE ONLY.** If the server finds live keys (`sk_live_`), it refuses to start any payment.

## 1. Paste these into Paystack

Go to Paystack Dashboard → **Settings → API Keys & Webhooks**, make sure the **Test** keys tab is selected, then:

| Field | Value |
|---|---|
| **Test Callback URL** | `https://barometer-swerve-yearly.ngrok-free.dev/payment/callback` |
| **Test Webhook URL** | `https://barometer-swerve-yearly.ngrok-free.dev/api/pay/webhook` |

The webhook matters most for M-Pesa, because the rider approves on their phone, away from the browser.

Click **Save changes**.

- **This ngrok address is fixed.** It was verified on 2026-12-15 by restarting the tunnel and getting the same URL. You only need to paste it once.
- **Callback URL:** where Paystack sends the rider's browser after hosted checkout. The page confirms the payment and shows a receipt.
- **Webhook URL:** where Paystack's servers confirm the payment directly, even if the rider closes the browser. Every request must carry a valid `x-paystack-signature` (HMAC-SHA512 of the raw body, using the secret key); anything else gets 401.
- **Each transaction also sends its own `callback_url`.** It uses the tunnel when ngrok is running and `http://localhost:3000/payment/callback` when it isn't, so the in-dashboard popup works on the laptop even without the tunnel.

## 2. M-Pesa prompt to a phone number (STK push)

Choose the **M-Pesa prompt** tab, enter a Kenyan number in any common format (`0712 345 678`, `+254712345678`, `254712…` or `0110…`), and press **Send M-Pesa prompt**:

1. The backend calls Paystack `POST /charge` with `mobile_money: { phone: "+2547…", provider: "mpesa" }` and `currency: "KES"`. The server computes the amount.
2. If Paystack answers **`pay_offline`**, the rider gets the M-Pesa PIN prompt on their phone. The app shows "M-Pesa prompt sent to +254 712 *** 678" with a 3-minute countdown (Paystack's limit is 180 s).
3. **Approval arrives** through the signed `charge.success` webhook, which starts the charge, and the app also checks with Paystack every 3 s. Once confirmed, the screen shows **Paid ✓** and the e-boda rides in. A late approval still starts the charge, through the webhook.
4. **If Paystack answers `success` immediately,** the backend confirms it with Paystack and starts the charge in the same request. Paystack's sandbox test number does this.
5. **If Paystack answers `failed`,** the app shows Paystack's reason, e.g. "Insufficient funds".

**Sandbox behaviour (important):**
- **Paystack's test number `0710 000 000` (`+254 710 000 000`) approves instantly, with no prompt.** Verified live on 2026-12-15 against your test keys: status `success`, channel `mobile_money`, "Approved". There's a one-click link to it under the phone field.
- **Confirmed: Paystack's sandbox does not send prompts to real phones.** On 2026-12-15, two attempts with a real Safaricom number were declined by Paystack with *"Declined. Please use the test mobile money number since you are doing a test transaction."* The app now shows this plainly, with a **Use 0710 000 000** button. Real PIN prompts need **live** Paystack keys, which means real money and an activated business account; this demo refuses live keys by design.
- **The full phone number is never sent back to the browser or stored.** Only a masked version is shown.

## 2b. Real phone prompts: Safaricom Daraja sandbox

Paystack's sandbox can't prompt real phones, so **real Safaricom numbers go to Safaricom's Daraja sandbox**. It sends a real M-Pesa PIN prompt. Paystack's test number `0710 000 000` still goes to Paystack, and card payments stay on Paystack.

```text
DARAJA_CONSUMER_KEY=...       # developer.safaricom.co.ke → your app
DARAJA_CONSUMER_SECRET=...
DARAJA_PASSKEY=...            # Lipa Na M-Pesa sandbox passkey
DARAJA_SANDBOX_AMOUNT=1       # optional; every sandbox prompt asks for this (default KES 1)
DARAJA_SHORTCODE=174379       # optional; Safaricom's public sandbox paybill
```

**Safety and security:**
- Only the sandbox host is ever called.
- Every prompt asks for **KES 1**, whatever package is chosen; the receipt shows both the package price and the sandbox amount.
- Safaricom's callbacks aren't signed. The callback URL carries a secret token (`/api/pay/stk/cb/<token>`, derived from the consumer secret), and every "success" is double-checked with Safaricom's STK query before charging starts.
- Duplicate callbacks never charge twice, and amount mismatches are rejected.

**Results:**
- Approval → **Paid ✓** and the e-boda charges.
- Otherwise the app shows Safaricom's reason: "Request cancelled by user", "No response from user" (prompt expired after about a minute), or a wrong PIN.
- If the Safaricom sandbox is busy, the app offers the Paystack test number instead.
- The callback needs the ngrok tunnel. Without it, the app still finds the result by checking with Safaricom every 8 s.

**Live check (2026-12-15):** a KES 1 prompt to a real Safaricom number was accepted by Safaricom ("Request accepted for processing"). It expired unanswered ("No response from user"), and the app showed that reason.

## 3. Keys (`.env` in the project root, never committed)

```text
PAYSTACK_SECRET_KEY=sk_test_...   # backend only
PAYSTACK_PUBLIC_KEY=pk_test_...   # the only key the browser may see
PUBLIC_BASE_URL=                  # optional; the backend auto-detects a running ngrok tunnel
```

Variable names must not contain spaces. `TEST SECRET KEY = …` is silently skipped by the `.env` parser, which is why those lines were renamed to the names above.

The backend reads `.env` on every payment call, so adding or changing keys needs no restart. If your variables have different names, any variable containing both `PAYSTACK` and `SECRET` (or `PUBLIC`) is picked up.

## 4. Run the demo with payments

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1 -Public
```

This starts the backend, the frontend and an ngrok tunnel to port 3000, then prints both Paystack URLs and the rider-page URL. Keep the ngrok window open during the demo.

- **Dashboard:** press **C**, click **Pay & charge** in the header, or use the button in the EV panel.
- **Rider page:** open `/rider`. On a phone, use `https://barometer-swerve-yearly.ngrok-free.dev/rider`. On a free ngrok plan, the first visit from a browser shows an ngrok warning page; click **Visit Site**.

## 5. Test payment details (from paystack.com/docs/payments/test-payments)

| Method | Details |
|---|---|
| Card, no validation (easiest) | `4084 0840 8408 4081`, any future expiry (e.g. 12/30), CVV `408` |
| Card with PIN + OTP | `5060 6666 6666 6666 666`, CVV `123`, PIN `1234`, OTP `123456` |
| M-Pesa prompt (sandbox) | `0710 000 000` / `+254 710 000 000`: approves instantly, no PIN |
| Declined card (to show failure) | `4084 0800 0000 5408`, CVV `001` |

## 6. How it works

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

## 7. Offline fallback (no internet at the venue)

When Paystack or the backend can't be reached, the dialog shows **Simulate payment (offline demo)**.
- **Backend up:** it records a `SIM-…` payment, labelled *Simulated*, that never counts as revenue.
- **Backend down:** it simulates the charge in the browser.

Either way the bike still rides in and charges, and the UI never claims money moved.

## 8. Verification done (2026-12-15)

- **Backend pytest (15 payment tests):** signature required (missing or wrong → 401); duplicate webhook, webhook then verify, and verify then webhook each fulfil exactly once; amount mismatch rejected on both paths; price computed on the server; live keys refused; simulated payments labelled; no secret in any response.
- **Through the Next.js proxy and the public ngrok URL:** a signed `charge.success` was accepted and started a charge, a duplicate was ignored, and a tampered body got 401.
- **Browser (Playwright, `frontend/scripts/verify-payments.mjs`):** pay dialog, rider page and callback page render with no console errors. Screenshots are in `docs/screenshots/10-…12-…`.
- **Live sandbox, real Paystack test keys:** an M-Pesa charge to the test number was approved, confirmed, and started the e-boda charge. Run in the browser on the rider page with `frontend/scripts/verify-mpesa.mjs`; screenshots `13-…14-…`.
- **Waiting-for-approval screen** (`pay_offline` → countdown → Paid ✓) checked in the browser with a mocked Paystack reply (screenshot `15-…`), and covered by pytest. 5 M-Pesa tests: invalid number rejected, prompt then webhook fulfils once, pending stays pending, instant success, failure reason shown.
- **A real phone in the sandbox is declined by Paystack** (confirmed against your account; see §2).

## 9. Known issues

- **The checkout popup is loaded from Paystack's servers,** so real (test) payments need internet. The simulate button covers offline demos.
- **ngrok free tier:** first-time browser visitors see ngrok's warning page. Webhooks are not affected, because Paystack is not a browser.
- **Payments are stored in `backend/data/solaris.db`** (git-ignored). To clear the ledger, delete the rows or the file.
