# Overnight build: Solaris Grid AI — demo-ready by morning

> **FULL AUTONOMY: DO NOT ASK ANY QUESTIONS.** The user is asleep and will not answer until morning. Every question you ask wastes the whole night.
> - Do not ask for confirmation, approval, preferences or clarification. Do not ask "should I proceed?" Proceed.
> - When something is ambiguous, choose the option that best gets a working, good-looking demo. Write the choice in `MORNING_REPORT.md` and keep going.
> - When something fails, try another way: a different package, a fallback, or cutting scope. Never stop and wait.
> - Answers to likely questions:
>   - Framework: Next.js + TypeScript.
>   - Package managers: npm and uv.
>   - Ports: 3000 for the frontend, 8000 for the backend.
>   - You may install any npm or pip package, and any MCP server or skill.
>   - You may create, edit and delete any file in this folder, except `.env`, `solaris3d.html` and the PDF.
>   - You may run any build, test or dev-server command.
>   - Python 3.12 via uv.
>   - Blender is in `C:\Program Files\Blender Foundation\Blender 5.3\`.
>   - Design choices are yours.
> - Only stop when every phase is done or cut, the final commit is made, and `MORNING_REPORT.md` is written.

You are working alone overnight with no one to ask. The project is presented to judges at the **IEEE KSYP 2026** congress tomorrow. Make every decision yourself and write each one down in `MORNING_REPORT.md`. **What matters most: by morning there is a working, good-looking demo that clearly shows what the project does.** If you must choose, a polished, reliable demo beats a feature that is complete but fragile.

Working directory: `C:\Users\Administrator\Desktop\KSYP` (Windows 11, PowerShell and Git Bash available).

## 1. Read first (about 15 minutes)

1. `Solaris_Grid_AI_Project_Documentation.pdf`: the full spec. Read all 7 pages. Pay closest attention to §2.4 architecture, §3.3 API, §3.5 optimizer pseudocode, §3.6 dashboard, §3.7 worked example, and §4.5 scenario tests.
2. `solaris3d.html`: the current working prototype, a single-file Three.js scene. It already has:
   - the optimizer, with priorities clinic > homes > shops > EV and battery limits
   - a 24-hour day/night cycle
   - scenario buttons: Cloud, Demand Spike, E-Boda arrives
   - narration in English, Kiswahili and Dholuo through `speechSynthesis`
   - a scripted 90 s camera tour and a screen recorder

   **Every feature in this file must survive the migration.** It is the baseline you are improving. Do not edit or delete it; it stays as the emergency backup.
3. `.env` contains `NVIDIA_API_KEY`, `NVIDIA_BASE_URL` (OpenAI-compatible), `NVIDIA_MODEL_ID` and `ELEVENLABS_API_KEY`. Read the comments in it.
   - **Use `NVIDIA_MODEL_ID` exactly as given.** Do not swap in a reasoning model. Those return `content=None` and the summary silently falls back to the template.
   - Never print, log, commit or send any key to the browser.

## 2. What to build

```
KSYP/
  frontend/   Next.js (App Router) + TypeScript (strict) + Tailwind + react-three-fiber/drei + Recharts
  backend/    Python FastAPI (uv-managed, Python 3.12) — simulation, optimizer, forecast, NVIDIA AI
  assets/     Blender source files (.blend) and export scripts
  start.ps1   one command that starts backend + frontend and opens the browser
  README.md   how to run, architecture diagram (mermaid), demo walkthrough
  MORNING_REPORT.md
```

Why Next.js: the documentation says "Next.js dashboard", so the judges' document and the code must match. It also gives you a server-side route that can call the NVIDIA API if the Python backend is not ready, so the key stays off the browser either way.

### Golden rule: the demo must never break

The doc (§2.5, N2, §5.2) promises a **simulation fallback**. The frontend must run fully on its own, with an in-browser TypeScript port of the simulation and optimizer. When the FastAPI backend is reachable, the frontend uses it; when it is not, it falls back silently. A small badge shows the current mode: `Live backend` / `Offline simulation`. Label all numbers as **simulation** data, never as measured field results. The doc is strict about honesty of claims.

## 3. Phases, in priority order

Run `git init` first, add a `.gitignore` covering `.env`, `node_modules`, `.venv`, `.next` and `__pycache__`, then commit. Commit after every phase, so there is always a working state to roll back to. At the end of each phase, start the app and take screenshots with Playwright to confirm it actually works. Do not assume.

### Phase 0: tooling (≤ 45 min)

Install and register these MCP servers in your own MCP configuration, and confirm each one responds before relying on it:

| MCP server | Command | Use |
|---|---|---|
| **Blender MCP** (ahujasid/blender-mcp) | `uvx blender-mcp` | Build high-quality 3D assets in Blender |
| **Playwright MCP** | `npx @playwright/mcp@latest` | Open the app, click scenario buttons, take screenshots, check the console for errors |
| **Context7** | `npx -y @upstash/context7-mcp` | Up-to-date docs for Next.js, react-three-fiber, drei, FastAPI |

To set up Blender MCP:

1. Blender 5.3 is installed at `C:\Program Files\Blender Foundation\Blender 5.3\` but is not on PATH. Find `blender.exe` there.
2. Download `addon.py` from the blender-mcp GitHub repo. Install and enable it non-interactively: launch Blender with `--python <startup_script.py>`, where the script installs and enables the add-on and starts its socket server (port 9876). Read `addon.py` for the real operator and property names; do not guess them. No human will click anything in the Blender UI.
3. If Blender MCP cannot connect within about 30 minutes, **use the fallback and move on**: write Python `bpy` scripts and run Blender headless, `blender.exe -b --python assets/build_scene.py`, to model and export `.glb` files directly. The goal is the 3D assets, not the MCP connection itself.

Skills: if your environment supports Agent Skills, install `frontend-design` and `webapp-testing` from https://github.com/anthropics/skills and use them. If not, skip this.

### Phase 1: TypeScript frontend port (~2.5 h) — required

Port `solaris3d.html` to Next.js + TypeScript.

- Use react-three-fiber with drei: `OrbitControls`, `Environment`, `ContactShadows`, `Html`/`Text` labels.
- The 3D scene is a `'use client'` component, loaded with `dynamic(..., { ssr: false })`.

**Simulation core:** `frontend/lib/sim/` holds pure, typed functions with no React in them:

- `optimizer.ts`, which implements the §3.5 pseudocode exactly:
  - priorities: clinic 100, homes 80, shops 60, EV 50 (flexible), flexible loads 30
  - battery state-of-charge (SOC) floor 20%, ceiling 95%
  - peak reserve when a peak is forecast within 60 min
  - a log entry of action + reason every cycle
- `profiles.ts`: solar and load profiles.
- `types.ts`.
- Write unit tests (Vitest) that reproduce the **§3.7 worked example table** for 500 W constrained and 800 W surplus supply, plus the §4.5 acceptance scenarios. The most important one: **critical (clinic) load is never unserved**.

**Dashboard layout:** the 3D village is the hero, filling the background, with a glassmorphism dashboard over it. It has the doc's five views plus the decision panel (§3.6):

1. **Live energy:** solar, battery SOC, each zone and EV, with animated bars and a 24 h line chart.
2. **AI forecast:** a 60 min demand and solar forecast chart, with the persistence baseline shown alongside.
3. **Community zones:** clinic, homes and shops with served/requested power and priority badges.
4. **EV charging:** session state (charging / throttled / delayed), solar share of the charge, ETA.
5. **Alerts:** low SOC, overload, cloud cover, spike.
6. **Decision panel (the most important view):** a large card that states *what the system decided and why*, e.g. "EV throttled to 40% — preserving battery for the predicted evening peak". It has a timeline of past decisions.

Also add:

- **A "Baseline vs Solaris" comparison** (§4.2): run both modes on identical profiles and show the six metrics side by side:
  - daytime load share
  - curtailed solar
  - peak-to-average ratio
  - battery depth of discharge
  - solar share of EV charging
  - unserved critical energy

  This is the strongest evidence for judges. Make it a clear, beautiful panel, with a toggle that shows the unmanaged EV deepening the evening peak, like Figure 1 in the doc.
- **Everything from the old file, kept:**
  - the three scenario buttons
  - EN / Kiswahili / Dholuo narration and the language badge
  - the voice toggle and speed control
  - the scripted 90 s camera-tour demo ("Play demo")
  - the screen recorder
  - auto-rotate

**Visual direction:** a premium, cinematic look suited to energy-tech and Kenya.

- Use a dark UI with solar-gold, energy-green and EV-cyan accents.
- Use a real font through `next/font`.
- Add bloom (`@react-three/postprocessing`) on energy flows and lit windows.
- Make the sky change smoothly with time of day.
- Use animated particles along the power lines whose speed scales with watts.
- Make it responsive for laptop and phone (N7).
- It must look excellent on a projector at 1920×1080.

### Phase 2: NVIDIA AI integration (~1.5 h) — required

Build the **minimal FastAPI backend** now, even if the rest of the backend comes later.

- `backend/app/ai.py` uses the `openai` Python client with `base_url=NVIDIA_BASE_URL` and `model=NVIDIA_MODEL_ID`, loaded from the root `.env` with `python-dotenv`.

**AI features:**

1. **AI decision explainer:** `POST /ai/explain` takes the current state, allocation and forecast and returns structured JSON:
   `{headline, reason, action, impact, language}`.
   - The language is en, sw or luo, matching the current UI language.
   - Validate the JSON with Pydantic. If the response is missing or invalid (for example `content=None`), fall back to the rule-based reason text. Never show an error to the judges.
   - Call it only when the decision state changes, debounce to at most one call per ~5 s, and cache by state key.
   - Show "✨ AI explanation" in the decision panel, with the rule-based reason underneath. This matches the doc's explainability promise (O5, N4).
2. **"Ask Solaris" operator chat:** `POST /ai/chat`, a slide-out panel where a judge can type questions such as "Why did the EV stop charging?" or "How much solar did we save today?".
   - Ground the answers in the live state, the decision log and key facts from the documentation, which you put in the system prompt.
   - Stream the response if that is easy.
   - Tell the model to say it is a simulation and never to invent measured results.
3. **Mirror in Next.js:** add a `frontend/app/api/ai/[...]/route.ts` with the same contract. Use it if FastAPI is down, so the AI still works when only the frontend runs. It reads the key server-side only.

Optional, only if time remains: ElevenLabs text-to-speech for narration through a backend proxy (`ELEVENLABS_API_KEY`), using a multilingual model. Always fall back to browser `speechSynthesis`.

### Phase 3: Blender MCP visual upgrade (timebox ~3 h)

Use Blender (through MCP, or headless `bpy` scripts) to build a stylised, cohesive low-poly Kenyan mini-grid village. Export it as optimised `.glb` with Draco or meshopt compression, aiming for under 5 MB in total, into `frontend/public/models/`. Assets:

- a solar array on mounting frames
- a battery and inverter container
- an ESP32 control hub with a glowing LED
- a clinic with a red cross
- 3 homes with corrugated roofs
- a row of shops/dukas
- an e-boda (electric motorcycle) and a charging post
- power poles and cables
- acacia trees
- a terrain base

Requirements:

- Name the emissive window meshes and other key meshes clearly (e.g. `Clinic_Window`, `Shop_Window`, `EV_Screen`), so the frontend can drive their glow from the simulation.
- Keep the same layout and coordinates as the current scene, so the energy-flow paths still line up.
- Save the `.blend` sources and scripts in `assets/`.
- Take a Blender render as a hero image for the README and slides.

**Timebox strictly.** The Phase 1 procedural scene must keep working until the GLBs are in and verified. If the assets are not clearly better by the end of the timebox, ship the procedural scene and record what happened in the report.

### Phase 4: Full Python backend (~2 h) — after phases 1–3 are solid

Use `uv` with **Python 3.12** (`uv python install 3.12`; the system Python 3.14 may lack ML wheels).

- **Endpoints from doc §3.3:** `POST /energy`, `GET /energy/current`, `GET /energy/history`, `GET /forecast`, `GET /allocation`, `POST /charging`, `GET /alerts`.
- **Scenario endpoints:** `POST /scenario/{cloud|spike|ev|lowbattery}`.
- **A WebSocket or SSE stream** for live state every 2 s.
- **Simulation engine:** a background task that generates readings, as if from the ESP32, through the same optimizer in Python. The optimizer must give **identical results to the TypeScript one**: share the test cases from the §3.7 table, and test both with pytest.
- **Storage:** SQLite with the tables from §3.3.
- **Forecast:** scikit-learn on synthetic community profiles, with the features from §3.4 (hour, day type, lags at 15/30/60 min, rolling mean, light, temperature). Train a RandomForest or GradientBoosting model and report **MAE/MAPE against the persistence baseline**. Show those numbers in the forecast view. Skip XGBoost unless it installs cleanly.
- **Docs:** `/docs` (Swagger) should look tidy. Judges may open it.
- **Wiring:** the frontend switches to the backend automatically when `http://localhost:8000/health` responds.

Skip MQTT and the ESP32 firmware. Mention them as "hardware integration path" in the README only.

### Phase 5: polish and verification (final 1–1.5 h) — required

- **Check every acceptance scenario in a real browser through Playwright:** cloud, spike, EV arrives, low battery, backend killed mid-demo. For each one, confirm that critical loads stay served, the decision panel updates, there are no console errors, and the fallback works.
- **Screenshots:** save them to `docs/screenshots/` at 1920×1080 and on a phone viewport.
- **Start script:** `start.ps1` must work from a clean shell: install if needed, start both servers, and open the browser.
- **Fallback build:** run `npm run build` and fix every TypeScript error. Strict mode stays on, no `any` escapes. As an offline fallback, provide a static export or `npm start` that works without internet. Bundle the fonts and models locally; no runtime CDN dependencies.
- **`MORNING_REPORT.md`** must contain:
  - what works
  - what was cut, and why
  - the exact commands to run the demo
  - a **3-minute demo script** for the presenters, saying which button to press and what to say
  - known issues
  - every decision you made on your own

## Rules

- **Never block on a question:** pick the sensible option, note it, continue.
- **Never leave the app broken at a commit point.** If something goes badly wrong, revert to the last good commit.
- **Never touch `.env` contents** or commit them. Never expose the keys client-side (no `NEXT_PUBLIC_` keys).
- **Do not modify or delete** `solaris3d.html` or the PDF.
- **No overclaiming:** the UI and the AI must present all figures as simulation or prototype outputs.
- **If a phase overruns its time by more than 50%, cut scope and move to the next phase.**

  Order of what can be dropped first, from first to last:
  1. ElevenLabs
  2. the full backend extras (Phase 4)
  3. Blender assets (keep the procedural scene)

  Never drop:
  - the TypeScript frontend
  - the decision panel
  - baseline vs Solaris
  - the AI explainer (with its fallback)
  - the offline simulation fallback
