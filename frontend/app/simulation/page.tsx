"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  BatteryWarning,
  Bell,
  ChevronDown,
  ChevronUp,
  GitCompareArrows,
  House,
  MessageCircleQuestion,
  PlugZap,
  Presentation,
  Sun,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useSolaris } from "@/lib/useSolaris";
import { LANG_LABEL } from "@/lib/sim/narration";
import { DecisionPanel } from "@/components/panels/DecisionPanel";
import { LiveEnergy } from "@/components/panels/LiveEnergy";
import { ForecastPanel } from "@/components/panels/ForecastPanel";
import { ZonesPanel } from "@/components/panels/ZonesPanel";
import { EvPanel } from "@/components/panels/EvPanel";
import { AlertsPanel } from "@/components/panels/AlertsPanel";
import { BaselinePanel } from "@/components/panels/BaselinePanel";
import { ScenarioBar } from "@/components/panels/ScenarioBar";
import AskSolaris from "@/components/AskSolaris";
import { PaymentsDialog } from "@/components/payments/PaymentsDialog";

const VillageScene = dynamic(() => import("@/components/VillageScene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#0a0e13] text-sm text-[#9aa7b4]">
      Loading 3D village…
    </div>
  ),
});

function fmtClock(timeHrs: number): string {
  const h = Math.floor(timeHrs) % 24;
  const m = Math.floor((timeHrs % 1) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function Kbd({ k }: { k: string }) {
  return (
    <kbd
      className="rounded border border-[rgba(255,255,255,0.16)] bg-white/5 px-1 text-[10px] leading-4 text-[#9aa7b4]"
      aria-hidden
    >
      {k}
    </kbd>
  );
}

type CollapseId = "live" | "zones" | "ev" | "forecast" | "alerts";

/** A dashboard panel that collapses in place to a slim icon bar (the decision panel never collapses). */
function Collapsible({
  id,
  icon,
  label,
  collapsed,
  onToggle,
  children,
}: {
  id: CollapseId;
  icon: ReactNode;
  label: string;
  collapsed: boolean;
  onToggle: (id: CollapseId) => void;
  children: ReactNode;
}) {
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => onToggle(id)}
        title={`Expand ${label}`}
        aria-label={`Expand ${label}`}
        className="font-body pointer-events-auto flex w-full items-center gap-2 rounded-xl border border-white/10 bg-[#0d1219]/70 px-3 py-2 text-xs text-[#9aa7b4] backdrop-blur-md transition-colors hover:border-white/25 hover:text-white"
      >
        {icon}
        <span>{label}</span>
        <ChevronDown size={14} className="ml-auto" aria-hidden />
      </button>
    );
  }
  return (
    <div className="relative">
      {children}
      <button
        type="button"
        onClick={() => onToggle(id)}
        title={`Collapse ${label}`}
        aria-label={`Collapse ${label}`}
        className="absolute top-2 right-2 rounded-lg p-1.5 text-[#9aa7b4]/70 transition-colors hover:bg-white/10 hover:text-white"
      >
        <ChevronUp size={15} aria-hidden />
      </button>
    </div>
  );
}

/** 24 h timeline scrubber: drag to any hour and the world follows (damped in the 3D layer). */
function TimelineScrubber({
  timeHrs,
  paused,
  onScrub,
}: {
  timeHrs: number;
  paused: boolean;
  onScrub: (hr: number) => void;
}) {
  return (
    <div className="mx-auto mb-2 w-full max-w-3xl rounded-xl border border-white/10 bg-black/70 px-4 pt-2 pb-1.5 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <span className="w-20 shrink-0 text-[11px] text-[#9aa7b4] tabular-nums">
          {fmtClock(timeHrs)} sim{paused ? " · held" : ""}
        </span>
        <input
          type="range"
          min={0}
          max={24}
          step={0.25}
          value={Math.min(24, Math.max(0, timeHrs))}
          onChange={(e) => onScrub(Number(e.target.value))}
          aria-label="24-hour timeline scrubber"
          className="w-full"
          style={{ accentColor: "#f5b301" }}
        />
      </div>
      <div className="flex justify-between pl-23 text-[9px] text-[#9aa7b4]/70 tabular-nums" aria-hidden>
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
    </div>
  );
}

export default function DashboardPage(): React.JSX.Element {
  const s = useSolaris();
  const [showBaseline, setShowBaseline] = useState(false);
  const [showAsk, setShowAsk] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [presentation, setPresentation] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<CollapseId, boolean>>({
    live: false,
    zones: false,
    ev: false,
    forecast: false,
    alerts: false,
  });
  const latest = s.snap.decisions[0] ?? null;
  const focusKey = s.focusKey;

  const toggleCollapse = (id: CollapseId): void => {
    setCollapsed((c) => ({ ...c, [id]: !c[id] }));
  };

  /* Demo keyboard shortcuts (bound once; refs avoid re-binding at 4 Hz). */
  const sRef = useRef(s);
  sRef.current = s;
  const uiRef = useRef({ showAsk, showBaseline, presentation, showPay });
  uiRef.current = { showAsk, showBaseline, presentation, showPay };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null;
      // Text entry swallows shortcuts (typing "b" in Ask must not open Baseline),
      // but range/slider focus must NOT block Esc and friends.
      if (t !== null) {
        if (t.tagName === "TEXTAREA" || t.isContentEditable) return;
        if (t.tagName === "INPUT" && !["range", "checkbox", "radio", "button", "submit"].includes((t as HTMLInputElement).type)) return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const h = sRef.current;
      switch (e.key) {
        case "1":
          h.triggerScenario("cloud");
          break;
        case "2":
          h.triggerScenario("spike");
          break;
        case "3":
          h.triggerScenario("ev");
          break;
        case "4":
          h.triggerScenario("lowbattery");
          break;
        case "b":
        case "B":
          setShowBaseline((v) => !v);
          break;
        case "a":
        case "A":
          setShowAsk((v) => !v);
          break;
        case "l":
        case "L":
          h.cycleLang();
          break;
        case "c":
        case "C":
          setShowPay((v) => !v);
          break;
        case "p":
        case "P":
          setPresentation((v) => !v);
          break;
        case " ":
          e.preventDefault();
          h.togglePause();
          break;
        case "Escape": {
          const ui = uiRef.current;
          if (ui.showPay) setShowPay(false);
          else if (ui.showAsk) setShowAsk(false);
          else if (ui.showBaseline) setShowBaseline(false);
          else if (h.focusKey !== null) h.focusOn(null);
          else if (ui.presentation) setPresentation(false);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const scenarioBar = (
    <ScenarioBar
      onScenario={(k: "cloud" | "spike" | "ev") => s.triggerScenario(k)}
      onDemo={s.toggleTour}
      onRecord={s.startRecording}
      recording={s.recording}
      autoRotate={s.autoRotate}
      onAutoRotate={s.setAutoRotate}
      speed={s.speed}
      onSpeed={s.cycleSpeed}
      voice={s.voice}
      onVoice={s.setVoice}
      lang={s.lang}
      onLang={s.cycleLang}
      paused={s.paused}
      onPause={s.togglePause}
    />
  );

  const decisionCard = (
    <DecisionPanel
      latest={latest}
      history={s.snap.decisions}
      ai={s.ai && !s.ai.fallback ? { headline: s.ai.headline, reason: s.ai.reason, model: s.ai.model } : null}
    />
  );

  return (
    <main className="font-body relative min-h-screen bg-[#0a0e13] text-white lg:h-screen lg:overflow-hidden">
      {/* 3D hero: stacked on phones, full-bleed background on laptops. */}
      <div className="relative h-[44vh] w-full lg:absolute lg:inset-0 lg:h-full">
        <VillageScene snap={s.snap} autoRotate={s.autoRotate && !s.tourRunning} camGoal={s.camGoal} onFocus={s.focusOn} />
      </div>

      {!s.chromeHidden && !presentation && (
        <div className="relative lg:pointer-events-none lg:absolute lg:inset-0">
          {/* Top scrim: keeps header readable against a bright midday sky. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 hidden h-32 bg-gradient-to-b from-black/70 via-black/35 to-transparent lg:block"
          />
          {/* Header */}
          <header className="flex flex-wrap items-center gap-2 px-3 pt-3 lg:absolute lg:inset-x-0 lg:top-0 lg:flex-nowrap lg:px-5 lg:pt-4">
            <div className="pointer-events-auto flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f5b301]/15">
                <Sun size={20} className="text-[#f5b301]" />
              </span>
              <div>
                <h1 className="font-display text-base font-bold leading-tight tracking-tight lg:text-lg">
                  Solaris Grid AI
                </h1>
                <p className="text-[11px] leading-tight text-[#9aa7b4]">
                  Solar mini-grid energy management · IEEE KSYP 2026
                </p>
              </div>
            </div>
            <div className="pointer-events-auto ml-auto flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold tabular-nums">
                {fmtClock(s.snap.timeHrs)}{s.snap.cloudActive ? " · Cloud" : ""}{s.snap.spikeActive ? " · Spike" : ""}{s.paused ? " · Paused" : ""}
              </span>
              <span className="rounded-md border border-[#f5b301]/40 bg-[#f5b301]/10 px-2 py-1 text-[11px] font-semibold text-[#f5b301]">
                SIMULATION
              </span>
              <span
                className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                  s.backendMode === "live"
                    ? "border-[#3ddc84]/40 bg-[#3ddc84]/10 text-[#3ddc84]"
                    : "border-white/15 bg-white/5 text-[#9aa7b4]"
                }`}
              >
                <span className={`live-dot h-1.5 w-1.5 rounded-full ${s.backendMode === "live" ? "bg-[#3ddc84]" : "bg-[#9aa7b4]"}`} />
                {s.backendMode === "live" ? "Live backend" : "Offline simulation"}
              </span>
              <span className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-semibold">
                {LANG_LABEL[s.lang]}
              </span>
              <button
                type="button"
                onClick={() => s.triggerScenario("lowbattery")}
                title="Low-battery drill: drop SOC to 15%"
                className="rounded-md border border-white/15 bg-white/5 p-1.5 text-[#9aa7b4] transition-colors hover:border-[#ff5d5d]/60 hover:text-[#ff5d5d]"
              >
                <BatteryWarning size={15} />
              </button>
              <button
                type="button"
                onClick={() => setShowBaseline(true)}
                title="Baseline vs Solaris comparison"
                className="flex items-center gap-1.5 rounded-md border border-[#f5b301]/40 bg-[#f5b301]/10 px-2 py-1.5 text-[11px] font-semibold text-[#f5b301] transition-colors hover:bg-[#f5b301]/20"
              >
                <GitCompareArrows size={15} /> Baseline vs Solaris <Kbd k="B" />
              </button>
              <button
                type="button"
                onClick={() => setShowAsk(true)}
                title="Ask Solaris operator chat"
                className="flex items-center gap-1.5 rounded-md border border-[#35d3ff]/40 bg-[#35d3ff]/10 px-2 py-1.5 text-[11px] font-semibold text-[#35d3ff] transition-colors hover:bg-[#35d3ff]/20"
              >
                <MessageCircleQuestion size={15} /> Ask Solaris <Kbd k="A" />
              </button>
              <Link
                href="/"
                title="Back to project overview"
                className="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-[#9aa7b4] transition-colors hover:border-white/40 hover:text-white"
              >
                <ArrowLeft size={14} aria-hidden /> Overview
              </Link>
              <button
                type="button"
                onClick={() => setShowPay(true)}
                title="Pay for an e-boda charge (M-Pesa sandbox)"
                className="flex items-center gap-1.5 rounded-md border border-[#c79bff]/40 bg-[#c79bff]/10 px-2 py-1.5 text-[11px] font-semibold text-[#c79bff] transition-colors hover:bg-[#c79bff]/20"
              >
                <Wallet size={15} /> Pay &amp; charge <Kbd k="C" />
              </button>
              <button
                type="button"
                onClick={() => setPresentation(true)}
                title="Presentation mode (P)"
                className="flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-[#9aa7b4] transition-colors hover:border-white/40 hover:text-white"
              >
                <Presentation size={15} /> Present <Kbd k="P" />
              </button>
            </div>
          </header>

          {/* Panel columns (slimmer than Night 1 so the 3D breathes). */}
          <div className="flex flex-col gap-3 p-3 lg:absolute lg:bottom-60 lg:left-5 lg:right-5 lg:top-[76px] lg:flex-row lg:gap-4 lg:overflow-hidden lg:p-0">
            <div className="slim-scroll pointer-events-auto order-2 flex w-full flex-col gap-3 lg:order-1 lg:w-[300px] lg:shrink-0 lg:overflow-y-auto lg:pr-1">
              {decisionCard}
              <Collapsible id="live" label="Live energy" icon={<Zap size={14} aria-hidden />} collapsed={collapsed.live} onToggle={toggleCollapse}>
                <LiveEnergy
                  solarW={s.snap.solarW}
                  soc={s.snap.soc}
                  alloc={s.snap.alloc}
                  req={s.snap.req}
                  history={s.history}
                  highlight={focusKey === "battery" || focusKey === "solar" ? focusKey : null}
                />
              </Collapsible>
            </div>
            <div className="order-3 hidden flex-1 lg:block" aria-hidden="true" />
            <div className="slim-scroll pointer-events-auto order-1 flex w-full flex-col gap-3 lg:order-3 lg:w-[300px] lg:shrink-0 lg:overflow-y-auto lg:pl-1">
              <Collapsible id="zones" label="Community zones" icon={<House size={14} aria-hidden />} collapsed={collapsed.zones} onToggle={toggleCollapse}>
                <ZonesPanel
                  req={s.snap.req}
                  alloc={s.snap.alloc}
                  highlight={focusKey === "clinic" || focusKey === "homes" || focusKey === "shops" ? focusKey : null}
                />
              </Collapsible>
              <Collapsible id="ev" label="EV charging" icon={<PlugZap size={14} aria-hidden />} collapsed={collapsed.ev} onToggle={toggleCollapse}>
                <EvPanel
                  status={s.snap.evStatus}
                  powerW={s.snap.alloc.ev}
                  solarSharePct={s.snap.evSolarShare}
                  etaMin={
                    (s.snap.evStatus === "charging" ||
                      s.snap.evStatus === "throttled" ||
                      s.snap.evStatus === "delayed") &&
                    Number.isFinite(s.snap.evEtaMin)
                      ? s.snap.evEtaMin
                      : null
                  }
                  sessionKwh={s.snap.sessionKwh}
                  highlight={focusKey === "ev"}
                  onCharge={() => setShowPay(true)}
                />
              </Collapsible>
              <Collapsible id="forecast" label="AI forecast" icon={<TrendingUp size={14} aria-hidden />} collapsed={collapsed.forecast} onToggle={toggleCollapse}>
                <ForecastPanel forecast={s.forecast} mae={s.forecastMae} mape={s.forecastMape} modelName={s.forecastModel} />
              </Collapsible>
              <Collapsible id="alerts" label="Alerts" icon={<Bell size={14} aria-hidden />} collapsed={collapsed.alerts} onToggle={toggleCollapse}>
                <AlertsPanel alerts={s.snap.alerts} />
              </Collapsible>
            </div>
          </div>

          {/* Timeline + caption + scenario controls */}
          <div className="pointer-events-auto px-3 pb-4 lg:absolute lg:inset-x-0 lg:bottom-0 lg:px-5 lg:pb-4">
            <TimelineScrubber timeHrs={s.snap.timeHrs} paused={s.paused} onScrub={s.scrubTo} />
            <div className="mx-auto mb-2 max-w-3xl rounded-xl border border-white/10 bg-black/70 px-4 py-2 text-center text-[13px] leading-snug backdrop-blur-md lg:text-sm">
              {s.recording && <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-red-500" />}
              {s.caption}
            </div>
            <div className="mx-auto w-fit max-w-full overflow-x-auto rounded-2xl border border-white/10 bg-[#0d1219]/85 p-1.5 backdrop-blur-xl">
              {scenarioBar}
            </div>
            <p className="mt-1.5 text-center text-[10px] text-[#9aa7b4]/70">
              All figures are simulation outputs — illustrative, not field measurements.
            </p>
          </div>
        </div>
      )}

      {/* Presentation mode: floating decision card + clock + scenario controls only. */}
      {!s.chromeHidden && presentation && (
        <div className="pointer-events-none fixed inset-0 z-40">
          <div className="absolute top-4 left-5 flex items-center gap-2">
            <span className="rounded-md bg-black/70 px-2.5 py-1.5 text-sm font-semibold tabular-nums backdrop-blur-md">
              {fmtClock(s.snap.timeHrs)}{s.paused ? " · Paused" : ""}
            </span>
            <span className="rounded-md border border-[#f5b301]/40 bg-black/70 px-2 py-1 text-[11px] font-semibold text-[#f5b301] backdrop-blur-md">
              SIMULATION
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPresentation(false)}
            title="Exit presentation (P)"
            className="pointer-events-auto absolute top-4 right-5 rounded-md border border-white/15 bg-black/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#9aa7b4] backdrop-blur-md transition-colors hover:text-white"
          >
            Exit present <Kbd k="P" />
          </button>
          {focusKey !== null && (
            <button
              type="button"
              onClick={() => s.focusOn(null)}
              title="Return to overview (Esc)"
              className="pointer-events-auto absolute top-14 right-5 rounded-md border border-white/15 bg-black/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#9aa7b4] backdrop-blur-md transition-colors hover:text-white"
            >
              Overview <Kbd k="Esc" />
            </button>
          )}
          <div className="slim-scroll pointer-events-auto absolute bottom-44 left-5 max-h-[52vh] w-[340px] max-w-[86vw] overflow-y-auto">
            {decisionCard}
          </div>
          <div className="pointer-events-auto absolute inset-x-0 bottom-0 px-5 pb-4">
            <TimelineScrubber timeHrs={s.snap.timeHrs} paused={s.paused} onScrub={s.scrubTo} />
            <div className="mx-auto w-fit max-w-full overflow-x-auto rounded-2xl border border-white/10 bg-[#0d1219]/85 p-1.5 backdrop-blur-xl">
              {scenarioBar}
            </div>
          </div>
        </div>
      )}

      {s.chromeHidden && (
        <div className="absolute inset-x-0 bottom-8 mx-auto w-fit max-w-[85%] rounded-xl bg-black/70 px-5 py-2.5 text-center text-sm backdrop-blur-md">
          {s.caption}
        </div>
      )}

      {/* Baseline vs Solaris overlay */}
      {showBaseline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm lg:p-6">
          <div className="slim-scroll max-h-full w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0d1219] p-4 lg:p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-base font-bold lg:text-lg">Baseline vs Solaris <span className="ml-1 rounded bg-white/10 px-1.5 py-0.5 align-middle text-[10px] font-medium text-[#9aa7b4]">sim</span></h2>
              <button
                type="button"
                onClick={() => setShowBaseline(false)}
                aria-label="Close comparison"
                className="rounded-lg p-1.5 text-[#9aa7b4] transition-colors hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            <BaselinePanel />
            <p className="mt-3 text-[11px] leading-relaxed text-[#9aa7b4]">
              Both modes face identical solar, community load, hardware and per-bike energy need on a
              representative 24 h simulation day — only EV timing and dispatch differ. Metrics that do
              not improve are shown as-is. All simulation.
            </p>
          </div>
        </div>
      )}

      <PaymentsDialog open={showPay} onClose={() => setShowPay(false)} onLocalSimulate={() => s.triggerScenario("ev")} />

      <AskSolaris open={showAsk} onClose={() => setShowAsk(false)} messages={s.messages} asking={s.asking} onSend={s.sendChat} />
    </main>
  );
}
