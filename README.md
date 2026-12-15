# Solaris Grid AI — IEEE KSYP 2026 demo

Forecast-driven energy management for solar mini-grids: a priority-weighted
optimizer shifts flexible e-boda charging into midday solar surplus and out of
the evening peak, while the clinic stays protected. Every decision is explained
on the dashboard, in English, Kiswahili or Dholuo.

> **All figures are simulation outputs** — illustrative, not field measurements.

## Run the demo

Prereqs: Node.js 20+, `uv`, Windows PowerShell. One command:

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

It installs only what is missing, starts the backend (`:8000`) and frontend
(`:3000`) in their own windows, and opens the browser. Close the two server
windows to stop. The frontend also runs fully on its own: with no backend it
silently uses the in-browser simulation (`Offline simulation` badge).

Manual equivalent:

```powershell
uv sync --project backend
npm install --prefix frontend
npm run build --prefix frontend
# window 1:
cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
# window 2:
npm start --prefix frontend   # http://localhost:3000
```

Backend API docs (Swagger): http://localhost:8000/docs

## Architecture

```mermaid
flowchart LR
    subgraph Edge["Edge (simulated)"]
        ESP32["ESP32 + INA219\n(simulated readings)"]
    end
    subgraph Backend["Python FastAPI :8000"]
        SIM["Sim engine\n2 s tick"]
        OPT["Optimizer §3.5\nclinic 100 > homes 80 > shops 60 > EV 50"]
        FC["Forecast\nridge regression vs persistence"]
        AI["NVIDIA AI\nexplain + chat"]
        DB[(SQLite)]
    end
    subgraph Frontend["Next.js :3000"]
        TS["TS sim + optimizer\n(offline fallback)"]
        UI["3D village (R3F)\n+ dashboard + decision panel"]
        MIRROR["/api/ai/* mirror\n(server-side key)"]
    end
    ESP32 -->|POST /energy| SIM
    SIM --> OPT --> DB
    SIM --> FC
    UI <-->|health + /energy/current\n+ /forecast| SIM
    UI --> AI
    UI --> MIRROR -->|fallback| AI
```

Offline rule: the frontend polls `/health`. When the backend answers, live
numbers drive the UI; otherwise the local TypeScript engine (same rules, same
profiles) drives it. The badge always shows the current mode.

## Layout

```text
KSYP/
  frontend/        Next.js App Router + TS strict + Tailwind + R3F + Recharts
    app/           page, layout, /api/ai/* mirror routes
    components/    VillageScene, panels/*, AskSolaris
    lib/sim/       types, profiles, optimizer, engine, narration (+ Vitest)
    scripts/       verify.mjs (Playwright acceptance + screenshots)
  backend/         FastAPI (uv, Python 3.12): sim, optimizer, forecast,
                   store (SQLite), ai (NVIDIA), SSE stream (+ pytest)
  assets/          Blender e-boda pipeline (boda.py → boda.blend → public/models/)
  frontend/public/models/ shipped GLBs (procedural fallback if one fails)
  docs/screenshots morning verification captures (created by verify.mjs)
  start.ps1        one-command demo start
  solaris3d.html   original prototype, kept as emergency backup (do not edit)
```

## Demo walkthrough (3 minutes)

1. **Live village (30 s).** The 3D mini-grid runs itself: sun arc, glowing
   windows at night, energy dots flowing to each zone. Point at the decision
   panel: every cycle states *what* was decided and *why*.
2. **Cloud (30 s).** Press **Cloud**: solar collapses, the EV throttles, the
   clinic stays fully served. The alert and decision update immediately.
3. **E-boda (30 s).** Press **E-boda** (or key **3**): a Blender-modelled
   bike rides in and charges from surplus; drag the 24 h timeline scrubber to
   the evening and watch charging pause for the peak.
4. **Baseline vs Solaris (45 s).** Press **B**: an e-boda stage with a fleet
   slider (1–10) and cloudy toggle, side-by-side 24 h charts, six metrics —
   the unmanaged EV deepens the evening peak, Solaris flattens it.
5. **Ask Solaris (30 s).** Press **A**, ask *"Why did the EV stop
   charging?"* — the answer is grounded in the live state and names the model
   that wrote it. Switch narration to Kiswahili or Dholuo (**L**) and press
   **Play demo** for the 90 s narrated tour.
6. **Present (any time).** **P** hides everything except the decision card,
   scenario buttons and clock; click any 3D building to glide to it
   (**Esc** returns); **Space** pauses; panels collapse to icon rails.

Full presenter script with exact lines: `MORNING_REPORT.md`.

## Testing

```powershell
npm test --prefix frontend            # Vitest: §3.7 table, §4.5 scenarios, §4.2 metrics
npm run typecheck --prefix frontend; npm run build --prefix frontend
backend\.venv\Scripts\python.exe -m pytest backend\tests -q
cd frontend; npm run verify           # needs the app running; screenshots to docs/
```

## Configuration

Root `.env` (never committed, never sent to the browser):

```text
NVIDIA_API_KEY=...        # server-side only (FastAPI + /api/ai/* routes)
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1
NVIDIA_MODEL_ID=nvidia/nemotron-3.5-bolt-e4b   # tried first; chain fails over from here
NVIDIA_FALLBACK_MODEL_IDS=  # optional comma-separated overrides for the fallback chain
ELEVENLABS_API_KEY=...    # only for scripts/generate-voice.mjs (pre-generates narration MP3s)
ELEVENLABS_VOICE_ID=      # optional; default Lu0MEEkGSbImpb3wVQ2m (Kevin King, Kenyan English & Swahili)
```

## Narration voice (ElevenLabs)

All 34 narration lines (EN / Kiswahili / Dholuo + guided-tour lines) are pre-generated with
ElevenLabs (`eleven_v4`, voice "Kevin King – Kenyan English & Swahili") into
`frontend/public/voice/` and committed. The demo plays these MP3s: instant, offline, and no API
key or credits needed at runtime. The browser voice is only a fallback for lines without a clip.
Dholuo has no ElevenLabs language, so it is read with Swahili pronunciation.

After editing narration text, run `node scripts/generate-voice.mjs` in `frontend/`. Only new or
changed lines are generated; `--dry-run` shows the character cost first.

## Payments (Paystack, test mode)

E-boda riders pay for a charge with Paystack (card or M-Pesa, **test mode only**).
The paid charge is then scheduled by the optimizer: solar surplus first, throttled
at the evening peak, with the clinic always protected. Open it with **C**, the
**Pay & charge** button, or the phone-sized `/rider` page.

```text
PAYSTACK_SECRET_KEY=sk_test_...   # backend only; live keys are refused
PAYSTACK_PUBLIC_KEY=pk_test_...   # the only key the browser sees
PUBLIC_BASE_URL=                  # optional; a running ngrok tunnel is auto-detected
```

- `start.ps1 -Public` also starts ngrok and prints the Paystack **Test Callback URL**
  (`/payment/callback`) and **Test Webhook URL** (`/api/pay/webhook`).
- The webhook verifies `x-paystack-signature` (HMAC-SHA512). Fulfilment is idempotent,
  and the server computes every price.
- **M-Pesa prompt:** enter a Safaricom number and a real PIN prompt arrives, sent by the
  **Safaricom Daraja sandbox** for KES 1 (`DARAJA_*` keys). Paystack's test number `0710 000 000`
  approves instantly with no prompt.
- If there's no internet, **Simulate payment (offline demo)** keeps the demo working,
  clearly labelled.
- Full setup, test cards and URLs: [PAYSTACK_SETUP.md](PAYSTACK_SETUP.md).

## Troubleshooting

- `start.ps1 cannot be loaded` → run via
  `powershell -ExecutionPolicy Bypass -File .\start.ps1` (one line above).
- Port busy → a previous run is still up; `start.ps1` reuses it automatically.
- `Live backend` never appears → check the backend window; the demo works
  fully in `Offline simulation` regardless.
- No AI explanation block → every NVIDIA model failed; the rule-based
  reason underneath is the same decision. The chat falls back likewise. The
  model label (e.g. `AI · nemotron-3.5-super`) only appears on live answers.
- No voice → click anywhere once (browsers need a gesture), check the volume
  toggle; Dholuo is read by the Swahili voice (no Luo TTS exists).
