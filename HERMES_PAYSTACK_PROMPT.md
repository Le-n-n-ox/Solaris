# Task: add Paystack payments to Solaris Grid AI (test mode), then give me the Paystack URLs

> **Work autonomously. Do not ask me questions.** Make sensible decisions, write each one down in `PAYSTACK_SETUP.md`, and keep going. If something fails, try another approach. Only stop when everything below is done and verified, or when you hit the safety stop in §1.

Project: `C:\Users\Administrator\Desktop\KSYP`
- **Frontend:** Next.js 15 + TypeScript in `frontend/`, port 3000.
- **Backend:** FastAPI in `backend/`, managed with uv, port 8000.
- `start.ps1` starts both servers.
- `MORNING_REPORT.md` and `README.md` describe the app. Read both first. Also skim `Solaris_Grid_AI_Project_Documentation.pdf`, §6.2 business model.
- The app works today. **Do not break any existing feature or test.**

**Before your first commit:**
- Work on branch **`feature/lennox`**. It is already checked out and tracks `origin/feature/lennox`.
- This repo has a leftover local git identity, "Muse Code". Remove it so commits use my global identity:
  `git config --local --unset user.name; git config --local --unset user.email`
- Do not add any AI co-author or "generated with" lines to commits.
- Push only to `origin feature/lennox`. Never push to `main` or `develop`. Never force-push.

## 1. Keys and safety

- I added the Paystack **secret key** and **public key** to the root `.env`. Find their variable names in `.env`, expected to be something like `PAYSTACK_SECRET_KEY` and `PAYSTACK_PUBLIC_KEY`. **Never print, log or commit their values.** When checking them, print only the prefix, e.g. `sk_test_…`.
- **Test mode only.** Confirm the keys start with `sk_test_` and `pk_test_`.
  - **Safety stop:** if they are live keys (`sk_live_`), build the feature but **do not run any transaction**, and say so clearly at the top of your final message.
- **The secret key stays on the backend.** Only the public key may reach the browser.
- `.env` must stay git-ignored. Do not edit any existing `.env` value. If a new variable is needed, add it to `.env` and document it in the README.

## 2. What the payment is for

The doc's business model (§6.2) includes **EV-charging fees**. Build this flow: an **e-boda rider pays for a charge**, and once the payment is confirmed, the Solaris optimizer schedules and delivers that charge in the simulation.

1. **Rider starts a charge.** The rider opens "Charge my e-boda". This is a button in the EV panel, plus a phone-sized `/rider` page if it doesn't exist yet.
2. **Rider chooses a package**, e.g. 1 kWh top-up or a 3 kWh full charge.
   - Show the price in KES, plus the Solaris recommendation: *"Charge now from solar surplus: KES X"* or *"Evening peak: charging will be throttled or delayed"*.
   - A cheaper solar-hour price is a nice touch, matching the time-of-use idea in doc reference [4]. Label the prices "illustrative".
   - **Compute the price on the server from the package ID. Never trust an amount sent by the browser.**
   - Keep amounts above Paystack's minimum for KES; check the Paystack docs.
3. **Backend `POST /payments/initialize`** calls Paystack `POST https://api.paystack.co/transaction/initialize` with:
   - `email`: a demo email field, prefilled
   - `amount` in subunits (KES × 100)
   - `currency: "KES"`
   - a unique `reference` (`SOL-<uuid>`)
   - `callback_url`
   - `metadata` (package, kWh, bike/session ID)
   - `channels: ["card", "mobile_money"]`

   Store the pending payment in SQLite with a new `payments` table next to the existing ones in `backend/app/store.py`.
4. **Checkout.** The primary path is the **Paystack Popup** (`@paystack/inline-js`, resumed with the `access_code` the backend returns), so the user never leaves the 3D dashboard. The fallback is a redirect to `authorization_url`, after which Paystack sends the user back to the **callback URL**.
5. **Callback page** `frontend/app/payment/callback/page.tsx` reads `?reference=` and asks the backend to verify it.
6. **Backend `GET /payments/verify/{reference}`** calls Paystack `GET /transaction/verify/{reference}`. Fulfil the payment only if all of these hold:
   - status is `success`
   - the amount matches what you stored
   - the currency is KES
7. **Backend `POST /payments/webhook`** must:
   - verify the `x-paystack-signature` header: HMAC-SHA512 of the **raw request body** using the secret key, compared with `hmac.compare_digest`; reject any mismatch with 401
   - handle `charge.success`
   - return 200 quickly
8. **Fulfilment** is a single **idempotent** function, called by both verify and the webhook. Calling it twice must never create two charging sessions. It:
   - marks the payment paid
   - creates the EV charging session in the simulation for the paid kWh, using the existing `POST /charging` / EV session logic
   - makes the e-boda ride in and charge in the 3D scene, with the optimizer deciding when and how fast, as it already does
9. **UI:**
   - a receipt card (reference, kWh, KES, status)
   - a "Paid ✓ — charging scheduled" state in the EV panel
   - a small "Payments / Revenue (test mode)" list or counter for the operator, which connects to the business model
   - a visible **"TEST MODE — no real money"** badge
10. **Offline fallback for the demo.** Venue internet may fail. If Paystack is unreachable, show a clearly labelled **"Simulate payment (offline demo)"** button. It runs the same fulfilment path but is marked `simulated`. It must never look like a real payment.

## 3. Public URLs for Paystack (callback and webhook)

Paystack's dashboard (Settings → API Keys & Webhooks) has a **Test Callback URL** field and a **Test Webhook URL** field. I want **both** filled in.

- **The webhook must be a public HTTPS URL.** Paystack's servers cannot reach `localhost`. ngrok v3 is installed and logged in on this machine (`ngrok.exe`; config at `C:\Users\Administrator\AppData\Local\ngrok\ngrok.yml`).
- **Use one tunnel for both URLs:** `ngrok http 3000`.
  - Add a Next.js rewrite in `next.config.ts` so `/api/pay/:path*` proxies to `http://127.0.0.1:8000/payments/:path*`.
  - The callback URL is then `https://<ngrok-domain>/payment/callback`.
  - The webhook URL is then `https://<ngrok-domain>/api/pay/webhook`.
  - Using one tunnel also lets a judge open `/rider` on a phone.
- **The rewrite must not change the raw body,** or the signature check fails. Test it.
  - If it does break the signature, tunnel the backend directly with a second tunnel to port 8000, and say which URL goes where.
- **Find out whether this ngrok account's domain is static.** Recent ngrok versions give free accounts one fixed dev domain. Restart the tunnel once and compare the URLs.
  - If the URL **is fixed**, use it. Hard-code it as `PUBLIC_BASE_URL` in `.env`.
  - If the URL **changes on every restart**, say so prominently: I would then have to update the Paystack dashboard each time.
- **Update `start.ps1`.** Add an optional `-Public` switch that also starts ngrok, waits for it, reads the public URL from `http://127.0.0.1:4040/api/tunnels`, and prints both Paystack URLs in large text.
- **Use the public base URL for `callback_url`** when sending `initialize`, so the redirect works from a phone too. When no tunnel is running, fall back to `http://localhost:3000/payment/callback`.

## 4. Testing (verify for real; do not assume)

- **Backend pytest:**
  - a correct signature is accepted, a wrong one gets 401, and a missing header gets 401
  - a duplicate webhook and a webhook followed by verify each create only one charging session
  - an amount mismatch is rejected
  - the price is computed on the server
  - the secret key never appears in any response (extend `tests/test_no_leak.py`)

  Mock the Paystack HTTP calls in these tests.
- **Live test-mode check:**
  - start everything, including ngrok
  - initialize a real test transaction against Paystack
  - complete it with Paystack's **documented test card**. Look up the current test card details in the Paystack docs; drive the checkout with Playwright if you can.
  - confirm that the verify call fulfils it and that the e-boda starts charging in the UI
- **Webhook check:** POST a correctly signed sample `charge.success` body to the **public ngrok webhook URL** and confirm it is accepted end to end through the tunnel and the rewrite.
- **No regressions:** all existing tests pass (`npm test`, `npx tsc --noEmit`, `npm run build`, backend pytest, and `npm run verify` if the app is running). Add screenshots of the payment flow to `docs/screenshots/`.

## 5. Deliverables

1. Working code, committed in logical steps on `feature/lennox` and pushed to `origin feature/lennox`.
2. **`PAYSTACK_SETUP.md`** containing:
   - the two URLs to paste
   - step-by-step dashboard instructions (Settings → API Keys & Webhooks → Test Callback URL and Test Webhook URL → Save)
   - whether the ngrok URL is fixed or changes
   - how to run the demo with payments (`start.ps1 -Public`)
   - the test card details
   - the offline fallback
   - known issues
3. A short "Payments" section added to `README.md`, and to the 3-minute demo script in `MORNING_REPORT.md`, e.g. *"Rider pays KES 60 by M-Pesa/card → Solaris schedules the charge into solar surplus"*.
4. **End your final message with exactly this block**, filled in:

```
=== PASTE INTO PAYSTACK (Settings → API Keys & Webhooks, TEST mode) ===
Test Callback URL: https://....../payment/callback
Test Webhook URL:  https://....../api/pay/webhook
ngrok URL is: FIXED / CHANGES ON RESTART
Webhook end-to-end test through tunnel: PASSED / FAILED
Live test payment: PASSED / FAILED / NOT RUN (reason)
```
