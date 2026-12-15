"use client";

/**
 * Central orchestrator: runs the offline simulation engine every frame,
 * overlays live backend numbers when reachable (silent fallback otherwise),
 * and owns narration, the scripted tour, recording and Ask Solaris chat.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CLINIC_W, EV_REQ_W, homesProfile, shopsProfile, solarProfile } from "./sim/profiles";
import { runComparison, SimEngine, type ComparisonResult, type ScenarioKind } from "./sim/engine";
import { LANG_NEXT, NARRATION, preloadVoice, speak, stopSpeech } from "./sim/narration";
import type { EvStatus, ForecastPoint, Lang, SimSnapshot, StateKey } from "./sim/types";
import { askSolaris, fetchExplanation, type AiExplanation, type ChatMessage } from "./ai";
import { runTour, type CamPose } from "./tour";
import { recordTour } from "./recorder";

const FASTAPI = "http://localhost:8000";

/* ---- Mutable 3D live store (Night-2 §2.0 items 2+3) ----
 * Written every animation frame by the sim loop below; read inside r3f
 * `useFrame` callbacks (VillageScene) without triggering React re-renders.
 * Single source of truth for the 3D view in both live and offline modes:
 * the scene damps toward these targets every frame and never snaps. */
export interface SceneLiveState {
  timeHrs: number;
  solarW: number;
  soc: number;
  reqClinic: number;
  reqHomes: number;
  reqShops: number;
  clinic: number;
  homes: number;
  shops: number;
  ev: number;
  /** Requested EV power (for charger screen states: charging/throttled/waiting). */
  evReq: number;
  /** EV session charge progress 0..1 for the 3D charger screen. */
  evProgress: number;
  /** Signed battery power: dischargeW - batteryCharge. */
  battNet: number;
  cloud: boolean;
  spike: boolean;
  bodaVisible: boolean;
  charging: boolean;
  backendLive: boolean;
}

export const sceneLive: SceneLiveState = {
  timeHrs: 6,
  solarW: 0,
  soc: 60,
  reqClinic: 0,
  reqHomes: 0,
  reqShops: 0,
  clinic: 0,
  homes: 0,
  shops: 0,
  ev: 0,
  evReq: 0,
  evProgress: 0,
  battNet: 0,
  cloud: false,
  spike: false,
  bodaVisible: false,
  charging: false,
  backendLive: false,
};

function writeSceneLive(s: SimSnapshot): void {
  sceneLive.timeHrs = s.timeHrs;
  sceneLive.solarW = s.solarW;
  sceneLive.soc = s.soc;
  sceneLive.reqClinic = s.req.clinic;
  sceneLive.reqHomes = s.req.homes;
  sceneLive.reqShops = s.req.shops;
  sceneLive.clinic = s.alloc.clinic;
  sceneLive.homes = s.alloc.homes;
  sceneLive.shops = s.alloc.shops;
  sceneLive.ev = s.alloc.ev;
  sceneLive.evReq = s.req.ev;
  sceneLive.battNet = s.alloc.dischargeW - s.alloc.batteryCharge;
  sceneLive.cloud = s.cloudActive;
  sceneLive.spike = s.spikeActive;
  sceneLive.bodaVisible = s.evStatus !== "idle" && s.evStatus !== "done";
  sceneLive.charging = s.alloc.ev > 1;
  sceneLive.backendLive = s.backendMode === "live";
}

/* ---- Click-to-focus presets (Night-2 §2.1) ---- */
export type FocusKey = "clinic" | "homes" | "shops" | "ev" | "battery" | "solar";

export const OVERVIEW_POSE: CamPose = { pos: [27, 20, 32], tgt: [1, 1, 1] };

/* Shifted with the village spread (components/scene/layout.ts, SPREAD_K 0.45). */
const FOCUS_POSES: Record<FocusKey, CamPose> = {
  clinic: { pos: [17.1, 4.5, -2.2], tgt: [11.6, 1.2, -7.7] },
  homes: { pos: [18.3, 4, 6], tgt: [12.2, 0.8, 0.5] },
  shops: { pos: [17.6, 4, 14.7], tgt: [11.6, 1, 9.2] },
  ev: { pos: [5.9, 3.5, 17.7], tgt: [1.2, 1, 11.9] },
  battery: { pos: [-6.6, 3.5, 10.8], tgt: [-11.6, 1.2, 5.8] },
  solar: { pos: [-5.6, 5.5, 1.2], tgt: [-11.6, 1, -5.8] },
};

/* Backend payload shapes (backend/app/main.py + sim.py + forecast.py). */
interface BackendSnapshot {
  sim_hour: number;
  solar_w: number;
  soc: number;
  cloud: boolean;
  spike: boolean;
  requested: { clinic: number; homes: number; shops: number; ev: number };
  allocation: {
    clinic: number;
    homes: number;
    shops: number;
    ev: number;
    battery_charge: number;
    discharge_w: number;
    headline: string;
    reason: string;
    action: string;
  };
  ev: { active: boolean; delivered_wh: number; session_wh: number; state: string; solar_share_pct: number };
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function isBackendSnapshot(u: unknown): u is BackendSnapshot {
  if (typeof u !== "object" || u === null) return false;
  const o = u as Record<string, unknown>;
  const req = o.requested as Record<string, unknown> | undefined;
  const alloc = o.allocation as Record<string, unknown> | undefined;
  const ev = o.ev as Record<string, unknown> | undefined;
  return (
    isNum(o.sim_hour) && isNum(o.solar_w) && isNum(o.soc) &&
    !!req && isNum(req.clinic) && isNum(req.homes) && isNum(req.shops) && isNum(req.ev) &&
    !!alloc && isNum(alloc.clinic) && isNum(alloc.ev) && typeof alloc.headline === "string" &&
    !!ev && typeof ev.active === "boolean"
  );
}

interface ForecastPayload {
  model: string;
  metrics: { mae_w: number; mape_pct: number; baseline_mae_w: number; baseline_mape_pct: number };
  points: { in_min: number; hour: number; demand_w: number; solar_w: number; persist_w: number }[];
}

function isForecastPayload(u: unknown): u is ForecastPayload {
  if (typeof u !== "object" || u === null) return false;
  const o = u as Record<string, unknown>;
  return typeof o.model === "string" && Array.isArray(o.points);
}

function deriveStateKey(
  soc: number, solarW: number, evReq: number, evAlloc: number, served: number,
): StateKey {
  if (soc < 20) return "low";
  if (evReq > 0) return evAlloc >= evReq - 1 ? "evfull" : evAlloc > 1 ? "evthr" : "evdel";
  if (solarW > served + 5) return "surplus";
  if (solarW < 20) return "night";
  return "deficit";
}

function mapEvStatus(active: boolean, st: string): EvStatus {
  if (!active) return st === "complete" || st === "done" ? "done" : "idle";
  if (st === "throttled") return "throttled";
  if (st === "delayed") return "delayed";
  return "charging";
}

export interface UseSolaris {
  snap: SimSnapshot;
  history: { t: number; solar: number; load: number }[];
  lang: Lang;
  cycleLang: () => void;
  voice: boolean;
  setVoice: (v: boolean) => void;
  speed: number;
  cycleSpeed: () => void;
  autoRotate: boolean;
  setAutoRotate: (v: boolean) => void;
  camGoal: CamPose | null;
  caption: string;
  backendMode: "live" | "offline";
  ai: AiExplanation | null;
  comparison: ComparisonResult;
  forecast: ForecastPoint[];
  forecastMae: number | null;
  forecastMape: number | null;
  forecastModel: string;
  triggerScenario: (k: ScenarioKind) => void;
  tourRunning: boolean;
  toggleTour: () => void;
  recording: boolean;
  startRecording: () => void;
  chromeHidden: boolean;
  messages: ChatMessage[];
  asking: boolean;
  sendChat: (q: string) => void;
  paused: boolean;
  togglePause: () => void;
  scrubTo: (hr: number) => void;
  focusKey: FocusKey | null;
  focusOn: (key: FocusKey | null) => void;
}

export function useSolaris(): UseSolaris {
  const engineRef = useRef<SimEngine | null>(null);
  if (!engineRef.current) engineRef.current = new SimEngine();

  const [snap, setSnap] = useState<SimSnapshot>(() => engineRef.current!.tick(0.016));
  const [lang, setLang] = useState<Lang>("en");
  const [voice, setVoiceState] = useState(true);
  const [speed, setSpeedState] = useState(1);
  const [autoRotate, setAutoRotateState] = useState(true);
  const [camGoal, setCamGoal] = useState<CamPose | null>(null);
  const [caption, setCaption] = useState("Click anywhere to enable voice · Bonyeza popote kuwasha sauti");
  const [backendMode, setBackendMode] = useState<"live" | "offline">("offline");
  const [ai, setAi] = useState<AiExplanation | null>(null);
  const [tourRunning, setTourRunning] = useState(false);
  const [recording, setRecording] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [asking, setAsking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [focusKey, setFocusKey] = useState<FocusKey | null>(null);
  const [liveForecast, setLiveForecast] = useState<{
    points: ForecastPoint[]; mae: number; mape: number; model: string;
  } | null>(null);

  const langRef = useRef(lang);
  const voiceRef = useRef(voice);
  const tourRef = useRef(false);
  const recordingRef = useRef(false);
  const tourCancel = useRef(false);
  const lastKeyRef = useRef<StateKey>("night");
  const lastNarRef = useRef(0);
  const lastAiRef = useRef(0);
  const aiCache = useRef(new Map<string, AiExplanation>());
  const backendRef = useRef<{ data: BackendSnapshot; at: number } | null>(null);
  const liveDecisions = useRef<SimSnapshot["decisions"]>([]);
  const pausedRef = useRef(false);
  const focusKeyRef = useRef<FocusKey | null>(null);
  /** Timeline scrub holds the offline engine for 15 min so the clock obeys the scrubber even when live. */
  const scrubHoldUntil = useRef(0);
  /** Set by scrubTo: redraw once even while paused, so the scrubbed hour shows immediately. */
  const scrubRefresh = useRef(false);
  const mergedRef = useRef<SimSnapshot | null>(null);

  const comparison = useMemo(() => runComparison(), []);

  const setVoice = useCallback((v: boolean) => {
    voiceRef.current = v;
    setVoiceState(v);
    if (!v && typeof window !== "undefined") stopSpeech();
  }, []);

  const setAutoRotate = useCallback((v: boolean) => {
    setAutoRotateState(v);
  }, []);

  const say = useCallback((line: StateKey | string, l: Lang): Promise<void> => {
    const text =
      typeof line === "string" && line in NARRATION.en ? NARRATION[l][line as StateKey] : (line as string);
    setCaption(text);
    if (!voiceRef.current) return Promise.resolve();
    return speak(text, l);
  }, []);

  // Fetch the ElevenLabs clip manifest early so the first narration starts instantly.
  useEffect(() => {
    preloadVoice();
  }, []);

  const setLangAndSay = useCallback(
    (l: Lang) => {
      langRef.current = l;
      setLang(l);
    },
    [],
  );

  const cycleLang = useCallback(() => {
    const next = LANG_NEXT[langRef.current];
    setLangAndSay(next);
    void say(lastKeyRef.current, next);
  }, [say, setLangAndSay]);

  const cycleSpeed = useCallback(() => {
    setSpeedState((s) => {
      const next = s >= 4 ? 1 : s * 2;
      if (engineRef.current) engineRef.current.speed = next;
      return next;
    });
  }, []);

  /* ---- main simulation loop ----
   * §2.0: sceneLive updates every frame (the 3D view reads it in useFrame
   * with damping, no re-render); React state — the dashboard panels —
   * updates at ~4 Hz. */
  useEffect(() => {
    const engine = engineRef.current!;
    let raf = 0;
    let prev = performance.now();
    let lastPush = 0;

    const toDisplay = (s: SimSnapshot): SimSnapshot => {
      const b = backendRef.current;
      if (b && Date.now() - b.at < 4000 && Date.now() > scrubHoldUntil.current) {
        const d = b.data;
        const served = d.allocation.clinic + d.allocation.homes + d.allocation.shops + d.allocation.ev;
        if (liveDecisions.current[0]?.headline !== d.allocation.headline) {
          liveDecisions.current.unshift({
            t: d.sim_hour,
            headline: d.allocation.headline,
            reason: d.allocation.reason,
            action: d.allocation.action,
          });
          if (liveDecisions.current.length > 60) liveDecisions.current.length = 60;
        }
        const evStatus = mapEvStatus(d.ev.active, d.ev.state);
        const remaining = Math.max(0, d.ev.session_wh - d.ev.delivered_wh);
        return {
          ...s,
          timeHrs: d.sim_hour,
          solarW: d.solar_w,
          soc: d.soc,
          req: { ...d.requested },
          alloc: {
            clinic: d.allocation.clinic,
            homes: d.allocation.homes,
            shops: d.allocation.shops,
            ev: d.allocation.ev,
            batteryCharge: d.allocation.battery_charge,
            dischargeW: d.allocation.discharge_w,
          },
          evStatus,
          evSolarShare: d.ev.solar_share_pct,
          evEtaMin: d.ev.active ? (d.allocation.ev > 1 ? (remaining / d.allocation.ev) * 60 : Number.POSITIVE_INFINITY) : 0,
          sessionKwh: d.ev.delivered_wh / 1000,
          decisions: liveDecisions.current,
          stateKey: deriveStateKey(d.soc, d.solar_w, d.requested.ev, d.allocation.ev, served),
          cloudActive: d.cloud,
          spikeActive: d.spike,
          backendMode: "live",
        };
      }
      return { ...s, backendMode: "offline" };
    };

    const frame = (now: number): void => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      // Paused: freeze the last merged frame (sim clock, backend overlay, narration all hold).
      if (!pausedRef.current) {
        const s = engine.tick(dt);
        // Narrate what is on screen (backend state when live), not the hidden local engine.
        const shown = toDisplay(s);
        if (!tourRef.current && shown.stateKey !== lastKeyRef.current && now - lastNarRef.current > 7000) {
          lastKeyRef.current = shown.stateKey;
          lastNarRef.current = now;
          void say(shown.stateKey, langRef.current);
        }
        mergedRef.current = shown;
      } else if (scrubRefresh.current) {
        // Paused + scrubbed: show the new hour now (sky, sun, loads), clock stays held.
        mergedRef.current = { ...engine.tick(0), backendMode: "offline" };
      }
      scrubRefresh.current = false;
      const merged = mergedRef.current ?? toDisplay(engine.tick(0));
      mergedRef.current = merged;
      writeSceneLive(merged);
      // Charger-screen progress comes from the authoritative side (backend session or local engine).
      const b = backendRef.current;
      if (merged.backendMode === "live" && b) {
        const sess = b.data.ev.session_wh;
        sceneLive.evProgress = sess > 0 ? Math.max(0, Math.min(1, b.data.ev.delivered_wh / sess)) : 0;
      } else {
        sceneLive.evProgress = engine.evProgress;
      }
      if (now - lastPush > 250) {
        lastPush = now;
        setSnap(merged);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [say]);

  /* ---- backend reachability poll (silent fallback) ---- */
  useEffect(() => {
    let stop = false;
    const poll = async (): Promise<void> => {
      try {
        const res = await fetch(`${FASTAPI}/energy/current`, { signal: AbortSignal.timeout(2000) });
        if (!res.ok) throw new Error("bad status");
        const data: unknown = await res.json();
        if (isBackendSnapshot(data)) {
          // Timeline scrub hold: stay on the offline engine so the clock obeys the scrubber.
          if (Date.now() < scrubHoldUntil.current) {
            backendRef.current = null;
            if (!stop) setBackendMode("offline");
            return;
          }
          backendRef.current = { data, at: Date.now() };
          if (!stop) setBackendMode("live");
          return;
        }
        throw new Error("bad shape");
      } catch {
        backendRef.current = null;
        if (!stop) setBackendMode("offline");
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 3000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  /* ---- live forecast poll ---- */
  useEffect(() => {
    if (backendMode !== "live") {
      setLiveForecast(null);
      return;
    }
    let stop = false;
    const poll = async (): Promise<void> => {
      try {
        const res = await fetch(`${FASTAPI}/forecast?horizon_min=60`, { signal: AbortSignal.timeout(4000) });
        if (!res.ok) return;
        const data: unknown = await res.json();
        if (!isForecastPayload(data) || stop) return;
        setLiveForecast({
          points: data.points.map((p) => ({ t: p.in_min, demand: p.demand_w, solar: p.solar_w, persistDemand: p.persist_w })),
          mae: data.metrics.mae_w,
          mape: data.metrics.mape_pct,
          model: `${data.model} · MAE ${data.metrics.mae_w.toFixed(1)} W (baseline ${data.metrics.baseline_mae_w.toFixed(1)})`,
        });
      } catch {
        /* keep previous */
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 30000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [backendMode]);

  /* ---- offline forecast from known schedules ---- */
  const offlineForecast = useMemo((): ForecastPoint[] => {
    const pts: ForecastPoint[] = [];
    const base = snap.timeHrs;
    const evAhead = snap.evStatus === "charging" || snap.evStatus === "throttled" || snap.evStatus === "delayed" ? EV_REQ_W : 0;
    const persist = snap.req.clinic + snap.req.homes + snap.req.shops + snap.req.ev;
    for (let m = 5; m <= 60; m += 5) {
      const h = (base + m / 60) % 24;
      pts.push({
        t: m,
        demand: CLINIC_W + homesProfile(h) + shopsProfile(h, false) + evAhead,
        solar: solarProfile(h, false),
        persistDemand: persist,
      });
    }
    return pts;
  }, [snap.timeHrs, snap.evStatus, snap.req]);

  const forecast = liveForecast?.points ?? offlineForecast;
  const forecastMae = liveForecast?.mae ?? null;
  const forecastMape = liveForecast?.mape ?? null;
  const forecastModel = liveForecast?.model ?? "schedule · offline sim";

  /* ---- AI explainer on decision change (debounced + cached + retried) ---- */
  const latestHeadline = snap.decisions[0]?.headline ?? "";
  // Refetch when the headline, the solar/SOC bucket or the language changes —
  // headline-only deps left stale midday text on screen at night.
  const aiSignal = `${latestHeadline}|${Math.round(snap.solarW / 50)}|${Math.round(snap.soc / 5)}|${lang}`;
  const [aiRetry, setAiRetry] = useState(0);
  const aiRetryCount = useRef(0);
  const aiRetryKey = useRef("");
  useEffect(() => {
    const d = liveDecisions.current[0] ?? null;
    const latest = snap.backendMode === "live" ? d : (snap.decisions[0] ?? null);
    if (!latest) return;
    const key = `${latest.action}|${latest.headline}|${Math.round(snap.solarW / 50)}|${Math.round(snap.soc / 5)}|${langRef.current}`;
    const hit = aiCache.current.get(key);
    if (hit) {
      setAi(hit);
      return;
    }
    if (aiRetryKey.current !== key) {
      aiRetryKey.current = key;
      aiRetryCount.current = 0;
    }
    // A debounced or failed fetch must NOT leave stale text: retry a few times, then wait for the next headline.
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRetry = (): void => {
      if (aiRetryCount.current >= 4) return;
      aiRetryCount.current += 1;
      retryTimer = setTimeout(() => setAiRetry((c) => c + 1), 5500);
    };
    const now = Date.now();
    if (now - lastAiRef.current < 5000) {
      scheduleRetry();
      return () => {
        if (retryTimer !== null) clearTimeout(retryTimer);
      };
    }
    lastAiRef.current = now;
    let cancelled = false;
    void fetchExplanation({
      timeHrs: snap.timeHrs,
      solarW: snap.solarW,
      soc: snap.soc,
      req: snap.req,
      alloc: snap.alloc,
      headline: latest.headline,
      reason: latest.reason,
      action: latest.action,
      language: langRef.current,
    }).then((r) => {
      if (cancelled) return;
      if (r) {
        aiCache.current.set(key, r);
        setAi(r);
      } else {
        scheduleRetry();
      }
    });
    return () => {
      cancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiSignal, aiRetry]);

  const togglePause = useCallback(() => {
    setPaused((p) => {
      pausedRef.current = !p;
      return !p;
    });
  }, []);

  const scrubTo = useCallback((hr: number) => {
    const clamped = ((hr % 24) + 24) % 24;
    engineRef.current!.demoSet({ hr: clamped });
    scrubRefresh.current = true;
    // Hold the scrubbed clock for a whole demo (the live backend clock can't be set from here).
    scrubHoldUntil.current = Date.now() + 15 * 60000;
    backendRef.current = null;
    setBackendMode("offline");
    const hh = String(Math.floor(clamped)).padStart(2, "0");
    const mm = String(Math.floor((clamped % 1) * 60)).padStart(2, "0");
    setCaption(`Timeline set to ${hh}:${mm} (simulation)`);
  }, []);

  /** Focus a building (smooth camera glide + panel highlight). Same key again, or null, returns to overview. */
  const focusOn = useCallback((key: FocusKey | null) => {
    const next = key !== null && focusKeyRef.current === key ? null : key;
    focusKeyRef.current = next;
    setFocusKey(next);
    setCamGoal(next === null ? { ...OVERVIEW_POSE } : { ...FOCUS_POSES[next] });
  }, []);

  const triggerScenario = useCallback((kind: ScenarioKind) => {
    const key = engineRef.current!.trigger(kind);
    lastKeyRef.current = key;
    lastNarRef.current = performance.now();
    void say(key, langRef.current);
    // Mirror to the backend sim when live (fire-and-forget).
    fetch(`${FASTAPI}/scenario/${kind}`, { method: "POST", signal: AbortSignal.timeout(2000) }).catch(() => undefined);
  }, [say]);

  const startTour = useCallback(async () => {
    if (tourRef.current || recordingRef.current) return;
    tourRef.current = true;
    tourCancel.current = false;
    focusKeyRef.current = null;
    setFocusKey(null);
    setTourRunning(true);
    try {
      await runTour({
        engine: engineRef.current!,
        setLang: setLangAndSay,
        say,
        setCam: setCamGoal,
        setAutoRotate,
        isCancelled: () => tourCancel.current,
      });
      setCaption("Tour finished — Asante, Erokamano, thank you!");
    } finally {
      tourRef.current = false;
      setTourRunning(false);
    }
  }, [say, setLangAndSay, setAutoRotate]);

  const toggleTour = useCallback(() => {
    if (tourRef.current) {
      tourCancel.current = true;
      if (typeof window !== "undefined") stopSpeech();
    } else {
      void startTour();
    }
  }, [startTour]);

  const startRecording = useCallback(() => {
    if (recordingRef.current || tourRef.current) return;
    recordingRef.current = true;
    setRecording(true);
    void recordTour({ countdown: setCaption, setChromeHidden, runTour: startTour })
      .catch((e: unknown) => {
        setCaption(`Recording cancelled: ${e instanceof Error ? e.message : "unknown error"}`);
      })
      .finally(() => {
        recordingRef.current = false;
        setRecording(false);
      });
  }, [startTour]);

  const sendChat = useCallback(
    (q: string) => {
      const question = q.trim();
      if (!question || asking) return;
      const userMsg: ChatMessage = { role: "user", content: question };
      const next = [...messages, userMsg];
      setMessages(next);
      setAsking(true);
      const s = snap;
      const eng = engineRef.current!;
      void askSolaris(
        question,
        {
          timeHrs: s.timeHrs,
          solarW: s.solarW,
          soc: s.soc,
          req: s.req,
          alloc: s.alloc,
          headline: s.decisions[0]?.headline ?? "",
          reason: s.decisions[0]?.reason ?? "",
          action: s.decisions[0]?.action ?? "",
          decisions: s.decisions.slice(0, 8).map((d) => `${d.headline} — ${d.reason}`),
          totals: { ...eng.totals },
        },
        next,
        langRef.current,
      )
        .then((answer) => {
          const assistantMsg: ChatMessage = {
            role: "assistant",
            content: answer ?? "The AI service is unreachable right now. The rule-based panel above still shows the live decision and reason (simulation).",
          };
          setMessages([...next, assistantMsg]);
        })
        .finally(() => setAsking(false));
    },
    [asking, messages, snap],
  );

  /* Downsample history for charts (4 Hz pushes, ≤1500 pts → ≤200). */
  const history = useMemo(() => {
    const h = snap.history;
    if (h.length <= 200) return h.slice();
    const step = h.length / 200;
    const out: { t: number; solar: number; load: number }[] = [];
    for (let i = 0; i < 200; i++) out.push(h[Math.floor(i * step)]);
    return out;
  }, [snap]);

  return {
    snap,
    history,
    lang,
    cycleLang,
    voice,
    setVoice,
    speed,
    cycleSpeed,
    autoRotate,
    setAutoRotate,
    camGoal,
    caption,
    backendMode,
    ai,
    comparison,
    forecast,
    forecastMae,
    forecastMape,
    forecastModel,
    triggerScenario,
    tourRunning,
    toggleTour,
    recording,
    startRecording,
    chromeHidden,
    messages,
    asking,
    sendChat,
    paused,
    togglePause,
    scrubTo,
    focusKey,
    focusOn,
  };
}
