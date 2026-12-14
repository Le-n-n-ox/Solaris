# MORNING REPORT — Solaris Grid AI, IEEE KSYP 2026

Built overnight 2026-12-14/15. **By morning: a working demo.** One command
starts it; every number is labeled simulation; nothing fragile is on the
critical path.

## 1. Exact commands

```powershell
# Start everything and open the browser (run from C:\Users\Administrator\Desktop\KSYP):
powershell -ExecutionPolicy Bypass -File .\start.ps1
# → frontend http://localhost:3000, backend http://localhost:8000/docs

# Morning acceptance + screenshots (needs the app running, ~2 min):
cd frontend; npm run verify
# → docs/screenshots/01-hero-1920.png … 09-phone-390.png, PASS/FAIL per check

# Unit suites:
npm test --prefix frontend            # 18/18 Vitest (sim core)
backend\.venv\Scripts\python.exe -m pytest backend\tests -q   # 12/12 optimizer; API tests need loopback (below)

# 30-second AI re-check (model was degraded overnight, see §5):
backend\.venv\Scripts\python.exe .\.scratch\live_ai.py   # want: fallback: False
```

## 2. Three-minute demo script (say this, press this)

> **0:00–0:30 — Live village.** Say: *"This is Solaris Grid AI, a smart
> controller for a Kenyan solar mini-grid — simulated live in your browser."*
> Point at the 3D village (sun arc, glowing windows, energy dots) and the gold
> **Decision** card: *"Every few seconds the optimizer states what it decided
> and why."* Note the `SIMULATION` and `Live backend` badges.
>
> **0:30–1:00 — Cloud.** Press **Cloud**. Say: *"A cloud front hits. Solar
> collapses — watch the EV throttle while the clinic stays at 100/100 W. The
> alert and the decision update together."*
>
> **1:00–1:30 — E-boda.** Press **E-boda**. Say: *"A rider arrives. The bike
> charges from surplus sunshine; at the evening peak the same bike would be
> delayed to protect homes."* Show the EV panel (state, solar share, ETA).
>
> **1:30–2:15 — Baseline vs Solaris.** Open **Baseline vs Solaris**. Say:
> *"Same 24-hour day, both modes. Six metrics: more daytime use, less
> curtailment, a flatter peak, shallower battery cycling, more solar into the
> bike — and zero unserved clinic energy."* Toggle the unmanaged-EV line:
> *"Without us, the bike charges at full power on arrival and deepens the
> evening peak — Figure 1 of our document."*
>
> **2:15–2:45 — Ask Solaris.** Open **Ask Solaris**, ask *"Why did the EV stop
> charging?"* Say: *"Grounded in the live state — and it always says
> simulation, never field data."*
>
> **2:45–3:00 — Close.** Cycle the language badge EN → SW → LUO, press
> **Play demo** for the 90 s narrated tour if time allows. Say: *"Clinics
> protected, surplus used, e-bodas charged smartly. Asante."*

Backup: if anything looks off, open `solaris3d.html` (original prototype,
untouched) — it runs standalone. If the backend window shows errors, just
close it: the dashboard falls back to `Offline simulation` silently.

## 3. What works (and how it was verified)

- **Sim core (TS):** optimizer implements §3.5 verbatim; **§3.7 table
  reproduced exactly** (500 W → 100/100/175/75/+50; 800 W → all +200);
  §4.5 scenarios (spike/cloud/EV/low-battery) with clinic never unserved;
  §4.2 comparison wins-or-ties unmanaged on all six metrics. **18/18 Vitest.**
- **Python twin:** same rules, same profiles, same §3.7 numbers; **12/12
  optimizer pytest.** TS↔Python parity checked case by case.
- **Forecast:** ridge regression on hour/lags/schedule features, MAE **6.3 W
  vs persistence 20.8 W** on hold-out — reported with the baseline in the UI.
- **Frontend:** `tsc --noEmit` strict clean, `next build` green, production
  `npm start`. Offline-first: works with zero backend; badge flips live when
  `:8000/health` answers. Fonts bundled locally (no runtime CDN).
- **3D + dashboard:** procedural R3F village (same coordinates as prototype),
  bloom, day/night, flow particles, 7 bilingual labels; five doc views +
  decision panel + baseline overlay + scenario bar + trilingual narration +
  voice/speed + 90 s tour + screen recorder + auto-rotate. All prototype
  features kept.
- **AI plumbing:** `POST /ai/explain` (FastAPI + Next.js mirror, Pydantic/
  JSON-validated, rule fallback on any failure incl. `content=None`) and
  `POST /ai/chat` grounded in live state. Keys server-side only; leak test
  asserts no key text in responses.
- **Ops:** `start.ps1` (install-if-missing, skips running servers, opens
  browser), `README.md` (run/architecture/walkthrough), `verify.mjs`
  (Playwright acceptance + 9 screenshots).

## 4. What was cut, and why

1. **ElevenLabs TTS** — browser `speechSynthesis` already narrates EN/SW (+LUO
   via the Swahili voice); a second TTS path adds failure modes, not value.
2. **Blender 3D assets** — cut per the drop order. No MCP/Blender-server path
   exists in this environment, and an unverifiable GLB swap was judged riskier
   than the working procedural scene. Coordinates/names kept GLB-ready; revival
   notes in `assets/README.md`.
3. **scikit-learn/numpy** — the sandbox proxy refused those wheels; the stdlib
   ridge model already sits at the noise floor, so RandomForest would add
   nothing. The code uses RF automatically if sklearn ever imports.
4. **MQTT/ESP32 firmware** — per prompt, documented as hardware path only.
5. **MCP servers (Blender/Playwright/Context7) / Agent Skills** — not available
   in this session; direct `blender.exe`/`npx`/file access used instead.

## 5. Known issues (read before presenting)

1. **NVIDIA model DEGRADED (biggest watch item).** The key is valid and the
   exact model ID is in the catalog, but every call fails with
   `400: DEGRADED function cannot be invoked` (NVIDIA-side outage, checked
   three times overnight, last at ~23:00). Effect: no "✨ AI explanation"
   block and chat answers use the rule-based fallback — the demo is complete
   without them. **Morning:** run the 30 s re-check in §1; if
   `fallback: False`, the AI blocks appear automatically (debounced, cached).
   I did NOT swap models (`.env` forbids it).
2. **Browser verification: done in-session, 12/12.** The sandbox initially
   blocked loopback, so servers+browser could not run; after permissions were
   lifted I ran the full Playwright suite for real: all scenarios, low-battery
   drill, baseline overlay, Ask chat, offline fallback, phone viewport, zero
   console/page/network errors. Screenshots in `docs/screenshots/` (also
   committed). Re-running `npm run verify` in the morning is still cheap
   insurance. Found this way and fixed: empty Recharts (frozen mount
   animation — disabled on live charts), a misleading "surplus" headline at
   dawn (now "battery supporting"), forecast anchored to the live clock,
   pre-filled 24 h history, header readability on bright sky, phone label
   crowding. Found earlier by line review: battery flow direction, two
   clock-format bugs, forecast axis units, solar scale, battery label, zone
   bars, tooltip text.
3. **Backend API tests: 34 passed, 1 skipped** (the skip is the live-NVIDIA
   test, gated on `SOLARIS_LIVE_AI=1`).
4. **Dholuo voice** is read by the Swahili TTS voice (no Luo voice exists in
   browsers) — same as the prototype.

## 6. Decisions made alone (overnight log)

- Kept `NVIDIA_MODEL_ID` exactly; on degradation show rule text with NO AI
  label rather than mislabeled text (honesty over impressiveness).
- Comparison day sized at 6 kWh from 80% (labeled in UI): the prototype's
  2 kWh profile set is energy-bankrupt over 24 h; both modes face identical
  storage and profiles.
- Stress overlap (cloud 10:00–10:30 on top of spike 10:00–10:20) so the
  peak-shave is real, not assumed; unmanaged = dumb charger (EV full power on
  arrival, per §4.2) so Figure 1 reproduces.
- Peak-reserve window 16:00–23:00 both languages (backend was 17–18 only).
- Forecast features: cyclical hour + lags + operating-schedule flags; raw
  `hour` cannot represent step changes (measured: 25.1 → 6.3 W MAE).
- Fonts via Fontsource files + `next/font/local` (Google Fonts blocked here;
  76 KB committed, fully offline).
- `npm run verify` uses system Chrome (`channel: "chrome"`) — no 170 MB
  browser download.
- Git: baseline → prompt grant → frontend → backend → (this report) commits;
  `.env`/keys never committed; `solaris3d.html`/PDF untouched.
