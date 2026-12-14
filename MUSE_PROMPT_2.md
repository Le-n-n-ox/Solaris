# Night 2: Solaris Grid AI — fix the gaps, then make the 3D world beautiful

> **FULL AUTONOMY: DO NOT ASK ANY QUESTIONS.** The user is asleep. Never ask for confirmation, approval or preferences, and never stop to wait. When a choice is ambiguous, pick the option that makes the demo more impressive and more reliable, log it in `MORNING_REPORT.md`, and continue. When something fails, try another approach or cut scope.
>
> **Permissions:** you may install any npm or pip package, MCP server or skill, and run any command, including `blender.exe`. You may create or edit any file in this folder except `.env`, `solaris3d.html` and the PDF.
>
> **Time:** the presentation is **tomorrow**. Start no new features after **06:30**. Between 06:30 and **07:30**, do the final verification, the final commit and the morning report.

Working directory: `C:\Users\Administrator\Desktop\KSYP`. This is Night 2.

**Read these first:**
- `MUSE_PROMPT.md`: the original spec.
- `MORNING_REPORT.md`: what you did on Night 1.
- `Solaris_Grid_AI_Project_Documentation.pdf`.

The existing app works: 18 Vitest and 34 pytest pass, and `tsc` is clean. **Keep it working.** Commit after every finished step. Before each commit, run `npm test`, `npx tsc --noEmit` and pytest. If a change makes things worse, revert it.

Last night you ran in a restricted sandbox. That is why the MCP servers, scikit-learn and Blender were unavailable. **Tonight you have unrestricted access. Try all three again.**

---

## PART 1: Close the gaps from Night 1 (timebox: 1.5 h, in this order)

### 1.1 The AI must actually work (CRITICAL)

I tested the NVIDIA API at 22:30. Results:

- `NVIDIA_MODEL_ID` (`nvidia/nemotron-3.5-bolt-e4b`) still returns **HTTP 400 on every call**. It is down on NVIDIA's side.
- These models on the same key **work right now**, each answering in about 1–3 s:
  - `nvidia/nemotron-3.5-super-vl-120b-a12b` (fastest)
  - `nvidia/nemotron-3-ultra-550b-a55b`
  - `nvidia/nemotron-3.5-lightning-30b-a3b`
- With `max_tokens=400`, all three returned real `content`. They do reason first, which uses up tokens. The `content=None` problem described in `.env` happens when `max_tokens` is too small.

What to do:

- In **both** `backend/app/ai.py` and `frontend/lib/server/nvidia.ts`, add a **model fallback chain**:
  1. Try `NVIDIA_MODEL_ID` first.
  2. Then try the models in the optional env var `NVIDIA_FALLBACK_MODEL_IDS` (comma-separated).
  3. If that var is not set, fall back to this default list in code: `nvidia/nemotron-3.5-super-vl-120b-a12b,nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3.5-lightning-30b-a3b`.
- **Do not edit `.env`.**
- Remember which model last succeeded and use it first next time.
- Use `max_tokens` of 1500 or more and a timeout of about 20 s. Strip any `<think>…</think>` text. Treat empty or `None` content as a failure and try the next model.
- Try passing `chat_template_kwargs: {"enable_thinking": false}` (or the model's documented equivalent) to make responses faster. Keep it only if live testing shows it helps.
- Show a small, subtle label in the UI with the model that answered, e.g. "✨ AI · nemotron-3.5-super". Keep the rule-based fallback for when every model fails.
- **Verify live:** `backend\.venv\Scripts\python.exe .scratch\live_ai.py` must print `fallback: False`. Then confirm in the browser that the decision panel shows the ✨ AI explanation and that Ask Solaris gives real answers in EN, SW and LUO.
- Update the skipped live-AI test so it covers the fallback chain.

### 1.2 "Baseline vs Solaris" currently proves nothing. Fix it honestly.

The panel shows 65.4% vs 65.2%, 1.87 vs 1.89, and 0.01 kWh curtailed in both modes. To a judge, that reads as "the system barely helps". The cause is the comparison scenario: one 150 W e-boda against about 400 W of community load and a large battery never stresses the system the way the doc's problem statement (§1.2, Figure 1) describes.

Redesign the comparison day so it represents the problem in the doc:

- Use an **e-boda stage with several bikes**. Riders mostly return and plug in during the evening (around 17:00–19:30), and a few charge at midday.
- Give the battery a realistic size relative to the load.
- Use a sunny midday that produces **real surplus**, which is curtailed when nothing uses it.

**Unmanaged mode:** every bike charges at full power the moment it arrives.

**Solaris mode:** apply the §3.5 rules.
- Shift flexible charging into midday surplus. Riders with a midday break can charge then.
- Throttle or delay evening charging.
- Protect the battery reserve.

Add a **"number of e-bodas" slider (1–10)** and a **"cloudy day" toggle**, so judges can watch the gap grow with fleet size. Interactive and honest beats a single cherry-picked number.

**Honesty rules:**
- Show every assumption in the panel: number of bikes, kWh per bike, arrival times, battery kWh, solar kWp.
- Never tune the numbers to fake a result. If a metric does not improve, show it as it is.
- Label everything simulation.

**Visuals:**
- Make Figure 1 of the doc come to life: two side-by-side 24 h charts (Unmanaged | Solaris), each with a solar area, a community load line and a load+EV line, matching the doc's colours.
- Animate the metric deltas, e.g. "Peak −23%".

Update the Vitest and pytest suites for the new scenario. The existing §3.7 and §4.5 tests must still pass.

### 1.3 Smaller gaps

- **scikit-learn:** run `uv add scikit-learn` in `backend/`. If it installs, the forecast uses RandomForest as the doc says (§3.4), still reported against the persistence baseline. If it does not, keep ridge and say so in the report.
- **MCP servers:** register Blender MCP (`uvx blender-mcp`), Playwright MCP (`npx @playwright/mcp@latest`) and Context7 (`npx -y @upstash/context7-mcp`). If MCP cannot be added inside this session, drive Blender headless (see Part 2). **Do not lose time on this.**
- **Agent Skills:** if supported, install `frontend-design` and `webapp-testing` from https://github.com/anthropics/skills.

---

## PART 2: The 3D world, all night (the rest of the time)

The user **does not like how it looks**, especially the 3D, and **the 3D view shakes**. The 3D village is the first thing judges see. It must look like a polished product: a warm, believable, stylised Kenyan mini-grid village. The current boxes, cones and flat green disc are not good enough.

**Work on one part at a time. Finish each part to a high standard before starting the next.**

### 2.0 Fix the shaking FIRST (before any new visuals)

I read `components/VillageScene.tsx` and `lib/useSolaris.ts`. These are the likely causes. Fix all of them, then confirm by recording a 10 s Playwright video or a sequence of screenshots of an orbit.

1. **`<OrbitControls target={[1, 1, 1]} …>` creates a new array on every render.** `useSolaris` calls `setSnap` every 100 ms, so the whole scene re-renders about 10 times per second. Each re-render resets the controls' target, which fights `autoRotate`, damping and `CameraRig`. That is the jitter. Fix: set the target once (a constant outside the component, or set it imperatively in an effect) and make the `ref` callback stable.
2. **The scene re-renders at 10 Hz through React state.** Move the per-frame simulation values into a ref or a small external store, such as zustand with transient `subscribe`. Read them inside `useFrame`, which mutates objects without re-rendering. Only the dashboard panels should re-render, at a throttled rate of about 4–5 Hz. Wrap static scene parts in `React.memo`.
3. **The backend snapshot and the local simulation fight each other.** In live mode, `timeHrs`, solar and SOC jump every time a poll arrives, so the sun, sky and flows jump. Pick **one** source of truth for the 3D view and **smoothly interpolate** values (sun position, SOC level, glow intensity, flow speed) towards their targets with a frame-rate-independent damp, such as `THREE.MathUtils.damp` or `maath/easing`. Never snap them.
4. **`CameraRig` lerps the camera while OrbitControls also moves it.** During the tour, disable the controls or drive the camera only through `CameraControls` from drei, which has smooth built-in `setLookAt(..., true)` transitions. Replace `OrbitControls` + `CameraRig` with drei `CameraControls`. Add these limits:
   - polar angle between about 20° and 80°, so the camera never goes underground or straight down
   - a minimum and maximum distance
   - smooth damping
   - slow auto-rotate that pauses while the user is interacting and resumes after 5 s
5. **Bug:** `shadow-camera-bottom={20}` should be `-20`. Use one shadow-casting light with a tight frustum, a sensible `shadow-bias`/`normalBias`, and a 2048 map size.
6. **`<Html>` labels move with the DOM and stutter.** Replace them with drei `<Billboard>` + `<Text>` (SDF text), or keep `Html` with `transform`/`occlude` and fade them by camera distance.
7. **Performance budget:** a steady 60 fps at 1920×1080 on this laptop. Measure it (r3f-perf or `stats.js`) and log the numbers in the report.
   - Cap dpr at `[1, 1.5]`.
   - Use `<AdaptiveDpr>` and `<PerformanceMonitor>` to lower quality automatically.
   - Instance repeated meshes such as trees, poles and panels.
   - Use one `EffectComposer` with Bloom (+ SMAA, + subtle Vignette).

**Commit as soon as the view is rock-steady.**

### 2.1 Layout: give the 3D room to breathe

Right now the panels cover about 40% of the screen and the 3D is squeezed into the middle.

- Make the side panels slimmer and more translucent, and make them collapsible. Each panel collapses to an icon rail; the decision panel stays visible.
- Add a **Presentation mode** (key `P`). It hides everything except a floating decision card, the scenario buttons and the clock, so the 3D fills the projector.
- Add **keyboard shortcuts** for the live demo:

  | Key | Action |
  |---|---|
  | `1` | Cloud |
  | `2` | Spike |
  | `3` | E-boda |
  | `4` | Low battery |
  | `B` | Baseline vs Solaris |
  | `A` | Ask Solaris |
  | `L` | Language |
  | `Space` | Pause |

- Add a **24 h timeline scrubber**: drag to any hour and the world (sun, sky, lights, loads) follows smoothly. This is very useful for presenting.
- Clicking a 3D building focuses the camera on it (a smooth `CameraControls` transition) and highlights that building's panel. Clicking it again, or pressing Esc, returns to the overview.

### 2.2 Asset pipeline (Blender)

**How to drive Blender:**
- Use Blender MCP if it is connected.
- Otherwise run Blender headless: `"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python assets/scripts/<part>.py`. Model with `bpy` scripts and export `.glb`.
- Keep every script and `.blend` source in `assets/`.

**Art direction:** one consistent, stylised low-poly style, warm and handcrafted.
- Earthy red murram ground, corrugated iron roofs, painted walls in Kenyan village colours (ochre, teal, white with a coloured band), acacia trees.
- Use one shared colour palette and **one texture atlas or gradient palette material** for everything, so it all looks like one world.
- Bevel edges slightly so they catch light.
- **Bake ambient occlusion in Blender** (Cycles) into vertex colours or a lightmap. This single step makes low-poly scenes look much better.

**Export rules:**
- glTF binary with Draco or meshopt compression; load with drei `useGLTF`, with the decoder files bundled locally. No CDN.
- Under about 15 MB for all assets in total.
- Keep the existing world coordinates, so the simulation and energy-flow anchor points still line up.
- **Name the meshes the code drives:** `Clinic_Window`, `Home_Window_0..2`, `Shop_Window`, `EV_Screen`, `Battery_Level`, `Hub_LED`, `Streetlight_*`. Their emissive glow must keep responding to the simulation.

**Loop for each part:**
1. Build the part in Blender.
2. Render a preview into `docs/3d-progress/<part>-blender.png`.
3. Export it and integrate it.
4. Take Playwright screenshots at **4 fixed camera views × day (12:00) and night (20:30)**.
5. Compare them with the previous screenshots in `docs/3d-progress/`. **Keep the part only if it is clearly better.** If not, iterate or revert.
6. Commit.

If an asset fails to load, the procedural version must render instead. Use an error boundary plus `Suspense`, and never show a blank scene.

### 2.3 Parts, in priority order (one at a time)

1. **Ground, terrain and sky** (biggest visual win):
   - Replace the flat disc with a gently sculpted terrain island in red murram, grass patches and dirt paths connecting the buildings. The terrain fades into fog at the edges, so there is no visible edge of the world.
   - Use drei `<Sky>` driven by the simulated sun, plus `<Stars>` and moonlight at night.
   - Use warm golden-hour colours at dawn and dusk.
   - Animate exposure and tone mapping (ACES) over the day.
2. **Solar array:** panels with visible cells and aluminium frames on tilted mounting rails, cables running to the battery house, and a subtle sun-glint highlight at midday.
3. **Clinic:** a whitewashed walled building with a red-cross sign, a covered veranda, a small water tank on a stand (the doc mentions water pumping), and windows that glow warmly at night. It is a critical load, so give it a soft protective outline or pulse whenever the optimizer protects it.
4. **Homes (3):** each one slightly different, with corrugated roofs, doors, small yards and a light at the door. The windows glow in proportion to served power.
5. **Shops / duka row:** painted shop fronts with awnings and hand-painted-style signs (keep the text simple and legible), and crates outside. They flicker or dim visibly when the optimizer throttles them during a spike.
6. **E-boda stage and charger:**
   - a stylised electric motorcycle model (generic, not a real brand)
   - a charging kiosk with a shade roof
   - a screen showing the charge percentage
   - When a charge is requested, the boda **rides in along the path and parks**, the cable connects and the screen animates. When charging finishes it rides away. When the optimizer throttles or delays charging, the screen colour and text change: charging, throttled or waiting.
7. **Battery house and ESP32 control hub:** a small container with a visible battery rack. The SOC level shows as a glowing bar on the wall. The ESP32 box sits on a pole with a blinking LED and a small antenna, plus subtle "data pulse" rings each optimizer cycle (that is the AI deciding).
8. **Power network:** wooden poles with **sagging catenary cables** between them. **The energy-flow particles travel along the cable curves** (CatmullRom or `CubicBezier` curves), not in straight lines through the ground. Particle colour, density and speed scale with watts, and the particles bloom.
9. **Vegetation and props:** use instancing for acacia trees, a few shrubs, a fence and a water point. Add gentle wind sway in the vertex shader. Include a few simple stylised people or a goat only if they look good; otherwise leave them out.
10. **Weather and time effects:**
    - The **Cloud** scenario brings visible clouds that drift over and shadow the panels, and the sky dims.
    - At night, streetlights come on and windows glow.
    - **Low battery:** non-critical lights go dark one by one, and the clinic stays lit. This is the clearest visual proof of the priority logic, so make it dramatic.

### 2.4 More features, only if time remains

Do these only after the 3D parts above look great.

- **Impact counters** (doc §6.3): kWh of solar recovered, a CO₂-avoided estimate and KES of extra charging revenue, accumulating live. Show each formula and emission factor in a tooltip, and label everything simulation.
- **"How it works" overlay:** an animated version of doc Figure 2. Sensors (INA219) → ESP32 → MQTT → FastAPI + AI → decision → relays. Each stage highlights in the 3D scene as the overlay steps through. This shows the hardware story even though there is no physical hardware in the demo.
- **AI operator report:** a "Generate today's report" button. NVIDIA (with the fallback chain) writes a short operator summary of the simulated day in the current language, which can be downloaded as Markdown or PDF.
- **Rider view** (`/rider` route): a phone-sized page where a rider requests a charge and sees "charging now / starts at 12:40 (solar surplus)". It talks to the same simulation. For the demo it can be opened in a second browser tab, so it must not depend on venue Wi-Fi.
- **Polished loading screen** while the assets load, with progress and the Solaris logo.
- **Update the scripted 90 s tour** (`lib/tour.ts`) to show off the new assets with the new camera transitions. It must stay in sync with the trilingual narration.

---

## Rules (same as Night 1, plus)

- Never leave `main` broken. The offline simulation fallback, the rule-based AI fallback and `solaris3d.html` must keep working.
- Keep every feature from Night 1:
  - the decision panel
  - the five views
  - the trilingual narration
  - Play demo
  - Record
  - `start.ps1`
  - `npm run verify`
- Update `frontend/scripts/verify.mjs` so it also checks:
  - that the GLBs load
  - fps of at least 50
  - no camera jitter (the camera target stays constant while idle)
  - Presentation mode
  - the shortcuts
- No secrets in client code. No overclaiming: every number is labelled simulation.
- If one 3D part takes more than about 1.5 h and still does not look clearly better, keep the best version so far and move on.

### Final steps (06:30–07:30)

- Run the full `npm run verify` and both test suites, then `npm run build`.
- Start everything with `start.ps1` and click through the 3-minute demo script exactly as a presenter would.
- Write fresh before/after screenshots to `docs/screenshots/`.
- Update `MORNING_REPORT.md` with:
  - what changed tonight
  - the fps numbers
  - whether the AI is live, and which model answered
  - an **updated 3-minute demo script** that uses Presentation mode and the keyboard shortcuts
  - known issues
- Make the final commit.
