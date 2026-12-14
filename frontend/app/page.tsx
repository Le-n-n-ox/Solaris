"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { BatteryWarning, GitCompareArrows, MessageCircleQuestion, Sun, X } from "lucide-react";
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

export default function DashboardPage(): React.JSX.Element {
  const s = useSolaris();
  const [showBaseline, setShowBaseline] = useState(false);
  const [showAsk, setShowAsk] = useState(false);
  const latest = s.snap.decisions[0] ?? null;

  return (
    <main className="font-body relative min-h-screen bg-[#0a0e13] text-white lg:h-screen lg:overflow-hidden">
      {/* 3D hero: stacked on phones, full-bleed background on laptops. */}
      <div className="relative h-[44vh] w-full lg:absolute lg:inset-0 lg:h-full">
        <VillageScene snap={s.snap} autoRotate={s.autoRotate && !s.tourRunning} camGoal={s.camGoal} />
      </div>

      {!s.chromeHidden && (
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
                {fmtClock(s.snap.timeHrs)}{s.snap.cloudActive ? " · Cloud" : ""}{s.snap.spikeActive ? " · Spike" : ""}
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
                <GitCompareArrows size={15} /> Baseline vs Solaris
              </button>
              <button
                type="button"
                onClick={() => setShowAsk(true)}
                title="Ask Solaris operator chat"
                className="flex items-center gap-1.5 rounded-md border border-[#35d3ff]/40 bg-[#35d3ff]/10 px-2 py-1.5 text-[11px] font-semibold text-[#35d3ff] transition-colors hover:bg-[#35d3ff]/20"
              >
                <MessageCircleQuestion size={15} /> Ask Solaris
              </button>
            </div>
          </header>

          {/* Panel columns */}
          <div className="flex flex-col gap-3 p-3 lg:absolute lg:bottom-28 lg:left-5 lg:right-5 lg:top-[76px] lg:flex-row lg:gap-4 lg:overflow-hidden lg:p-0">
            <div className="slim-scroll pointer-events-auto order-2 flex w-full flex-col gap-3 lg:order-1 lg:w-[330px] lg:shrink-0 lg:overflow-y-auto lg:pr-1">
              <DecisionPanel
                latest={latest}
                history={s.snap.decisions}
                ai={s.ai && !s.ai.fallback ? { headline: s.ai.headline, reason: s.ai.reason } : null}
              />
              <LiveEnergy solarW={s.snap.solarW} soc={s.snap.soc} alloc={s.snap.alloc} req={s.snap.req} history={s.history} />
            </div>
            <div className="order-3 hidden flex-1 lg:block" aria-hidden="true" />
            <div className="slim-scroll pointer-events-auto order-1 flex w-full flex-col gap-3 lg:order-3 lg:w-[350px] lg:shrink-0 lg:overflow-y-auto lg:pl-1">
              <ZonesPanel req={s.snap.req} alloc={s.snap.alloc} />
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
              />
              <ForecastPanel forecast={s.forecast} mae={s.forecastMae} mape={s.forecastMape} modelName={s.forecastModel} />
              <AlertsPanel alerts={s.snap.alerts} />
            </div>
          </div>

          {/* Caption + scenario controls */}
          <div className="pointer-events-auto px-3 pb-4 lg:absolute lg:inset-x-0 lg:bottom-0 lg:px-5 lg:pb-4">
            <div className="mx-auto mb-2 max-w-3xl rounded-xl border border-white/10 bg-black/70 px-4 py-2 text-center text-[13px] leading-snug backdrop-blur-md lg:text-sm">
              {s.recording && <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-red-500" />}
              {s.caption}
            </div>
            <div className="mx-auto w-fit max-w-full overflow-x-auto rounded-2xl border border-white/10 bg-[#0d1219]/85 p-1.5 backdrop-blur-xl">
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
              />
            </div>
            <p className="mt-1.5 text-center text-[10px] text-[#9aa7b4]/70">
              All figures are simulation outputs — illustrative, not field measurements.
            </p>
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
            <BaselinePanel solaris={s.comparison.solaris} baseline={s.comparison.baseline} peak={s.comparison.peak} />
            <p className="mt-3 text-[11px] leading-relaxed text-[#9aa7b4]">
              Both modes ran on an identical representative 24 h simulation day (EV sessions 09:00 and
              17:30, demand spike plus cloud passage 10:00–10:30, 6 kWh store from 80%). Unmanaged mode
              charges the EV at full power on arrival; Solaris throttles flexible loads and preserves the
              battery for the evening peak while the clinic stays fully served.
            </p>
          </div>
        </div>
      )}

      <AskSolaris open={showAsk} onClose={() => setShowAsk(false)} messages={s.messages} asking={s.asking} onSend={s.sendChat} />
    </main>
  );
}
