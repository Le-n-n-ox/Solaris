/**
 * Live simulation engine + baseline-vs-Solaris comparison runner.
 * Pure TypeScript, no React. All figures are simulation outputs.
 */
import {
  BATT_CAP_WH,
  BATT_MAX_W,
  SOC_CEIL,
  SOC_FLOOR,
  allocate,
} from "./optimizer";
import {
  CLINIC_W,
  EV_REQ_W,
  EV_SESSION_WH,
  homesProfile,
  peakForecastWithin60Min,
  shopsProfile,
  solarProfile,
} from "./profiles";
import type {
  AlertItem,
  Allocation,
  DecisionEntry,
  EvStatus,
  MetricSet,
  SimSnapshot,
  StateKey,
  ZoneRequest,
} from "./types";

export type ScenarioKind = "cloud" | "spike" | "ev" | "lowbattery";

/** Real seconds of scenario effect when triggered live (prototype values). */
const CLOUD_SECS = 25;
const SPIKE_SECS = 20;

let alertSeq = 0;

export class SimEngine {
  timeHrs = 6;
  soc = 60;
  speed = 1;
  /** When true, suppress random EV arrivals (scripted tour controls the state). */
  scripted = false;

  private cloudT = 0;
  private spikeT = 0;
  private evReqW = 0;
  private evDoneWh = 0;
  private evSolarWh = 0;
  private evTargetWh = EV_SESSION_WH;
  private evDone = false;
  private lastHeadline = "";
  private stateOverride: { key: StateKey; left: number } | null = null;
  private activeAlerts = new Set<string>();

  decisions: DecisionEntry[] = [];
  alerts: AlertItem[] = [];
  history: { t: number; solar: number; load: number }[] = [];
  private histMin = -1;

  constructor() {
    this.seedHistory();
  }

  /**
   * Pre-fill the 24 h chart with a representative simulated yesterday ending
   * at the current clock, so the chart is meaningful from the first second.
   * Same profiles and optimizer as live mode; EV sessions at 09:00 and 17:30.
   */
  private seedHistory(): void {
    for (let back = 1435; back >= 0; back -= 5) {
      const h = (((this.timeHrs - back / 60) % 24) + 24) % 24;
      const session = (h >= 9 && h < 11) || (h >= 17.5 && h < 19.5);
      const solar = solarProfile(h, false);
      const req: ZoneRequest = {
        clinic: CLINIC_W,
        homes: homesProfile(h),
        shops: shopsProfile(h, false),
        ev: session ? EV_REQ_W : 0,
      };
      const r = allocate(solar, 60, req, peakForecastWithin60Min(h));
      this.history.push({ t: h, solar, load: r.clinic + r.homes + r.shops + r.ev });
    }
    this.histMin = Math.floor(this.timeHrs * 60);
  }

  /** Cumulative counters (Wh) for the operator view / Ask Solaris grounding. */
  totals = { servedWh: 0, solarUsedWh: 0, curtailedWh: 0, unservedCriticalWh: 0 };

  get cloudActive(): boolean {
    return this.cloudT > 0;
  }

  get spikeActive(): boolean {
    return this.spikeT > 0;
  }

  trigger(kind: ScenarioKind): StateKey {
    if (kind === "cloud") {
      this.cloudT = CLOUD_SECS;
      this.stateOverride = { key: "cloud", left: 8 };
      this.raise("cloud", "warn", "Cloud cover — solar output dropped, flexible loads reduced first.");
      return "cloud";
    }
    if (kind === "spike") {
      this.spikeT = SPIKE_SECS;
      this.stateOverride = { key: "spike", left: 8 };
      this.raise("spike", "warn", "Demand spike at the shops — lower-priority loads throttled, clinic untouched.");
      return "spike";
    }
    if (kind === "lowbattery") {
      this.soc = 15;
      this.stateOverride = { key: "low", left: 10 };
      return "low";
    }
    this.startEvSession();
    this.stateOverride = { key: "ev", left: 8 };
    return "ev";
  }

  startEvSession(requestW = EV_REQ_W, targetWh = EV_SESSION_WH): void {
    this.evReqW = requestW;
    this.evTargetWh = targetWh;
    this.evDoneWh = 0;
    this.evSolarWh = 0;
    this.evDone = false;
  }

  /** Direct state control for the scripted demo tour. */
  demoSet(opts: { hr?: number; soc?: number; ev?: boolean; cloudSecs?: number; spikeSecs?: number }): void {
    if (opts.hr !== undefined) this.timeHrs = opts.hr;
    if (opts.soc !== undefined) this.soc = opts.soc;
    if (opts.ev === true) this.startEvSession();
    if (opts.ev === false) {
      this.evReqW = 0;
      this.evDone = false;
    }
    if (opts.cloudSecs !== undefined) this.cloudT = opts.cloudSecs;
    if (opts.spikeSecs !== undefined) this.spikeT = opts.spikeSecs;
  }

  endEvSession(): void {
    this.evReqW = 0;
  }

  private raise(id: string, level: AlertItem["level"], message: string): void {
    if (this.activeAlerts.has(id)) return;
    this.activeAlerts.add(id);
    this.alerts.unshift({ id: `${id}-${++alertSeq}`, level, message, t: this.timeHrs });
    if (this.alerts.length > 30) this.alerts.length = 30;
  }

  private clear(id: string): void {
    this.activeAlerts.delete(id);
  }

  tick(dtSec: number): SimSnapshot {
    const dtH = dtSec * 0.2 * this.speed; // 1 real second = 12 sim-minutes at x1
    this.timeHrs = (this.timeHrs + dtH) % 24;
    this.cloudT = Math.max(0, this.cloudT - dtSec);
    this.spikeT = Math.max(0, this.spikeT - dtSec);
    if (this.stateOverride) {
      this.stateOverride.left -= dtSec;
      if (this.stateOverride.left <= 0) this.stateOverride = null;
    }

    const solar = solarProfile(this.timeHrs, this.cloudActive);
    const req: ZoneRequest = {
      clinic: CLINIC_W,
      homes: homesProfile(this.timeHrs),
      shops: shopsProfile(this.timeHrs, this.spikeActive),
      ev: this.evReqW,
    };

    // Random midday e-boda arrival, as in the prototype.
    if (!this.scripted && !this.evReqW && this.timeHrs >= 9 && this.timeHrs < 14 && Math.random() < dtSec * 0.04 * this.speed) {
      this.startEvSession();
      this.stateOverride = { key: "ev", left: 8 };
    }

    const res = allocate(solar, this.soc, req, peakForecastWithin60Min(this.timeHrs));
    const served = res.clinic + res.homes + res.shops + res.ev;

    // EV session bookkeeping.
    if (this.evReqW > 0) {
      const solarFrac = served > 0 ? Math.min(1, solar / served) : 0;
      this.evDoneWh += res.ev * dtH;
      this.evSolarWh += res.ev * solarFrac * dtH;
      if (this.evDoneWh >= this.evTargetWh) {
        this.evReqW = 0;
        this.evDone = true;
      }
    }

    // Battery + curtailment.
    this.soc = Math.min(100, Math.max(0, this.soc + ((res.batteryCharge - res.dischargeW) * dtH * 100) / BATT_CAP_WH));
    const curtailed = Math.max(0, solar - served - res.batteryCharge);

    // Totals.
    this.totals.servedWh += served * dtH;
    this.totals.solarUsedWh += Math.min(solar, served + res.batteryCharge) * dtH;
    this.totals.curtailedWh += curtailed * dtH;
    this.totals.unservedCriticalWh += Math.max(0, req.clinic - res.clinic) * dtH;

    // Decision log (on change).
    if (res.headline !== this.lastHeadline) {
      this.lastHeadline = res.headline;
      this.decisions.unshift({ t: this.timeHrs, headline: res.headline, reason: res.reason, action: res.action });
      if (this.decisions.length > 60) this.decisions.length = 60;
    }

    // Edge-triggered alerts.
    if (this.soc < SOC_FLOOR) this.raise("lowsoc", "crit", "Battery low — only critical loads served.");
    else this.clear("lowsoc");
    const demand = req.clinic + req.homes + req.shops + req.ev;
    if (demand > solar + (this.soc > SOC_FLOOR ? BATT_MAX_W : 0)) {
      this.raise("overload", "warn", "Demand exceeds supply — flexible loads throttled.");
    } else this.clear("overload");
    if (this.cloudActive) this.raise("cloud", "warn", "Cloud cover — solar output dropped.");
    else this.clear("cloud");
    if (this.spikeActive) this.raise("spike", "warn", "Demand spike at the shops.");
    else this.clear("spike");

    // Narration state.
    const derived: StateKey =
      this.soc < SOC_FLOOR
        ? "low"
        : this.evReqW > 0
          ? res.ev >= this.evReqW - 1
            ? "evfull"
            : res.ev > 1
              ? "evthr"
              : "evdel"
          : solar > served + 5
            ? "surplus"
            : solar < 20
              ? "night"
              : "deficit";
    const stateKey = this.stateOverride?.key ?? derived;

    const evStatus: EvStatus =
      this.evReqW > 0
        ? res.ev >= this.evReqW - 1
          ? "charging"
          : res.ev > 1
            ? "throttled"
            : "delayed"
        : this.evDone
          ? "done"
          : "idle";

    const remaining = Math.max(0, this.evTargetWh - this.evDoneWh);
    const evEtaMin = this.evReqW > 0 ? (res.ev > 1 ? (remaining / res.ev) * 60 : Number.POSITIVE_INFINITY) : 0;

    // Sample history once per sim-minute so the 24 h chart spans a full day.
    const simMin = Math.floor(this.timeHrs * 60);
    if (simMin !== this.histMin) {
      this.histMin = simMin;
      this.history.push({ t: this.timeHrs, solar, load: served });
      if (this.history.length > 1500) this.history.splice(0, this.history.length - 1500);
    }

    const alloc: Allocation = {
      clinic: res.clinic,
      homes: res.homes,
      shops: res.shops,
      ev: res.ev,
      batteryCharge: res.batteryCharge,
      dischargeW: res.dischargeW,
    };
    return {
      timeHrs: this.timeHrs,
      solarW: solar,
      soc: this.soc,
      req,
      alloc,
      evStatus,
      evSolarShare: this.evDoneWh > 0 ? (this.evSolarWh / this.evDoneWh) * 100 : 0,
      evEtaMin,
      sessionKwh: this.evDoneWh / 1000,
      decisions: this.decisions,
      alerts: this.alerts,
      stateKey,
      cloudActive: this.cloudActive,
      spikeActive: this.spikeActive,
      backendMode: "offline",
      history: this.history,
    };
  }
}

/* ------------------------------------------------------------------ */
/* Baseline (unmanaged) allocation for the §4.2 comparison.            */
/* First-come service, EV always full power, battery with no floor.    */
/* ------------------------------------------------------------------ */

export function allocateBaseline(
  solarW: number,
  soc: number,
  req: ZoneRequest,
): Allocation & { curtailedW: number } {
  const S = solarW + (soc > 0 ? BATT_MAX_W : 0);
  const clinic = Math.min(req.clinic, S);
  const homes = Math.min(req.homes, Math.max(0, S - clinic));
  // Dumb charger: the EV draws full power on arrival (§4.2), ahead of shops.
  const ev = Math.min(req.ev, Math.max(0, S - clinic - homes));
  const shops = Math.min(req.shops, Math.max(0, S - clinic - homes - ev));
  const served = clinic + homes + shops + ev;
  const charge = soc >= 100 ? 0 : Math.min(Math.max(0, S - served), BATT_MAX_W, Math.max(0, solarW - served));
  const dischargeW = Math.max(0, served - solarW);
  return { clinic, homes, shops, ev, batteryCharge: charge, dischargeW, curtailedW: Math.max(0, solarW - served - charge) };
}

export interface ComparisonDay {
  t: string;
  solaris: number;
  baseline: number;
}

export interface ComparisonResult {
  solaris: MetricSet;
  baseline: MetricSet;
  peak: ComparisonDay[];
  forecast: { t: number; demand: number; solar: number; persistDemand: number }[];
}

/**
 * Run both modes on an identical representative 24 h simulation day:
 * EV sessions at 09:00 and 17:30, a demand spike 10:00-10:20 with a
 * cloud passage 10:00-10:30 on top of it (a realistic stress overlap).
 * Step: 1 minute.
 *
 * Sizing note: the comparison uses a 6 kWh store starting at 80% so the
 * simulated day is energy-viable (daily load ~7.3 kWh against ~3.1 kWh of
 * solar plus stored energy). The live demo keeps the prototype's 2 kWh
 * battery. Both modes face identical profiles and identical storage.
 */
export const COMPARISON_BATT_WH = 6000;
export const COMPARISON_START_SOC = 80;

export function runComparison(): ComparisonResult {
  const dtH = 1 / 60;
  const steps = 24 * 60;

  function simulate(managed: boolean): {
    m: MetricSet;
    hourlyLoad: number[];
    hourlySolar: number[];
  } {
    let soc = COMPARISON_START_SOC;
    let evReqW = 0;
    let evDoneWh = 0;
    let servedDay = 0;
    let servedNight = 0;
    let curtailed = 0;
    let minSoc = 100;
    let throughput = 0;
    let evWh = 0;
    let evSolarWh = 0;
    let unservedCrit = 0;
    const hourlyLoad = new Array<number>(24).fill(0);
    const hourlySolar = new Array<number>(24).fill(0);

    for (let s = 0; s < steps; s++) {
      const h = s / 60;
      const cloud = h >= 10 && h < 10.5;
      const spike = h >= 10 && h < 10 + 1 / 3;
      const session = (h >= 9 && h < 11) || (h >= 17.5 && h < 19.5);
      if (session && evReqW === 0 && evDoneWh === 0) evReqW = EV_REQ_W;
      if (!session) {
        evReqW = 0;
        evDoneWh = 0;
      }
      const solar = solarProfile(h, cloud);
      const req: ZoneRequest = { clinic: CLINIC_W, homes: homesProfile(h), shops: shopsProfile(h, spike), ev: evReqW };

      let a: Allocation;
      let curtW: number;
      if (managed) {
        const r = allocate(solar, soc, req, peakForecastWithin60Min(h));
        a = r;
        curtW = Math.max(0, solar - (r.clinic + r.homes + r.shops + r.ev) - r.batteryCharge);
      } else {
        const r = allocateBaseline(solar, soc, req);
        a = r;
        curtW = r.curtailedW;
      }
      const served = a.clinic + a.homes + a.shops + a.ev;

      if (evReqW > 0) {
        const frac = served > 0 ? Math.min(1, solar / served) : 0;
        evDoneWh += a.ev * dtH;
        evWh += a.ev * dtH;
        evSolarWh += a.ev * frac * dtH;
        if (evDoneWh >= EV_SESSION_WH) evReqW = 0;
      }

      const ceil = managed ? SOC_CEIL : 100;
      soc = Math.min(ceil, Math.max(0, soc + ((a.batteryCharge - a.dischargeW) * dtH * 100) / COMPARISON_BATT_WH));
      minSoc = Math.min(minSoc, soc);
      throughput += (a.batteryCharge + a.dischargeW) * dtH;
      curtailed += curtW * dtH;
      unservedCrit += Math.max(0, req.clinic - a.clinic) * dtH;
      if (h >= 6 && h < 18) servedDay += served * dtH;
      else servedNight += served * dtH;
      const bucket = Math.floor(h);
      hourlyLoad[bucket] += (served * dtH) / 1; // Wh in this hour -> avg W
      hourlySolar[bucket] += (solar * dtH) / 1;
    }

    const total = servedDay + servedNight;
    const mean = hourlyLoad.reduce((x, y) => x + y, 0) / 24;
    return {
      m: {
        daytimeSharePct: total > 0 ? (servedDay / total) * 100 : 0,
        curtailedKwh: curtailed / 1000,
        peakAvgRatio: mean > 0 ? Math.max(...hourlyLoad) / mean : 0,
        maxDodPct: 100 - minSoc,
        fullCycles: throughput / COMPARISON_BATT_WH / 2,
        evSolarSharePct: evWh > 0 ? (evSolarWh / evWh) * 100 : 0,
        unservedCriticalKwh: unservedCrit / 1000,
      },
      hourlyLoad,
      hourlySolar,
    };
  }

  const s = simulate(true);
  const b = simulate(false);
  const peak: ComparisonDay[] = s.hourlyLoad.map((v, i) => ({
    t: `${String(i).padStart(2, "0")}:00`,
    solaris: Math.round(v),
    baseline: Math.round(b.hourlyLoad[i]),
  }));
  // Forecast view reuses the representative day: demand + persistence baseline.
  const forecast = s.hourlyLoad.flatMap((v, i) =>
    [0, 15, 30, 45].map((m) => ({
      t: i + m / 60,
      demand: v,
      solar: s.hourlySolar[i],
      persistDemand: i === 0 ? v : s.hourlyLoad[i - 1],
    })),
  );
  return { solaris: s.m, baseline: b.m, peak, forecast };
}
