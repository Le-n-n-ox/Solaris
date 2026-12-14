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

  /** Charge progress of the active (or just finished) session, 0..1, for the 3D charger screen. */
  get evProgress(): number {
    if (this.evTargetWh <= 0) return 0;
    return Math.max(0, Math.min(1, this.evDoneWh / this.evTargetWh));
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

/* ------------------------------------------------------------------ */
/* E-boda stage comparison day (doc §1.2 / Figure 1, metrics §4.2).    */
/*                                                                     */
/* The old comparison ran one 150 W bike against ~400 W of community   */
/* load, which never stresses the system the way §1.2 describes. This  */
/* scenario models an e-boda STAGE with a fleet of bikes: most riders  */
/* return and plug in over 17:00-19:30, one bike charges on a midday   */
/* break, and a sunny midday produces real surplus that is curtailed   */
/* when nothing uses it.                                               */
/*                                                                     */
/* Both modes face identical solar, identical community load, identical */
/* hardware (2.0 kWp solar, 5 kWh store, 400 W battery power limit)    */
/* and identical per-bike energy needs. The ONLY differences are the   */
/* treatment under test:                                               */
/*  - Unmanaged: every bike charges at full power the moment it plugs  */
/*    in (§4.2 "first-come service"), battery with no floor.           */
/*  - Solaris: flexible sessions are scheduled into the midday surplus */
/*    window, evening charging is throttled by the §3.5 allocator, and */
/*    the 20% battery reserve is protected.                            */
/* Every sizing value below is echoed to the panel via FleetAssumptions */
/* so judges see all assumptions next to the numbers. All simulation.  */
/* ------------------------------------------------------------------ */

/** Fleet scenario sizing. Shown verbatim in the panel — keep in sync. */
export const FLEET_DEFAULT_BIKES = 6;
export const FLEET_MAX_BIKES = 10;
export const FLEET_KWH_PER_BIKE = 0.6;
export const FLEET_CHARGER_W = 150;
export const FLEET_MIDDAY_PLUG_HRS = 12; // the daily midday-break bike (both modes)
/** Flexible sessions Solaris moves here; staggered by FLEET_FLEX_STEP. */
export const FLEET_FLEX_START_HRS = 11.5;
export const FLEET_FLEX_STEP_HRS = 0.75;
export const FLEET_MAX_FLEX = 3;
export const FLEET_EVE_START_HRS = 17;
export const FLEET_EVE_END_HRS = 19.5;
export const COMPARISON_BATT_WH = 5000;
export const COMPARISON_START_SOC = 60;
export const COMPARISON_SOLAR_WP = 2000;
export const COMPARISON_CLOUD_FACTOR = 0.25; // same overcast factor as the live profiles

export interface FleetOptions {
  /** Number of e-bodas at the stage, clamped to 1-10. Default 6. */
  bikes?: number;
  /** Overcast day: solar scaled by 0.25 all day. Default false. */
  cloudy?: boolean;
}

export interface FleetAssumptions {
  bikes: number;
  kwhPerBike: number;
  chargerW: number;
  middayBikes: number;
  /** Evening sessions Solaris reschedules into the midday surplus window. */
  flexShifted: number;
  eveningBikesUnmanaged: number;
  eveningBikesSolaris: number;
  middayWindow: string;
  eveningWindow: string;
  batteryKwh: number;
  startSocPct: number;
  solarKwp: number;
  cloudy: boolean;
}

export interface FleetDayPoint {
  t: string;
  solar: number;
  community: number;
  total: number;
}

export interface FleetComparisonResult extends ComparisonResult {
  unmanagedDay: FleetDayPoint[];
  managedDay: FleetDayPoint[];
  assumptions: FleetAssumptions;
}

export function clampFleetSize(n: number): number {
  if (!Number.isFinite(n)) return FLEET_DEFAULT_BIKES;
  return Math.min(FLEET_MAX_BIKES, Math.max(1, Math.round(n)));
}

/** About a third of the fleet is flexible, up to FLEET_MAX_FLEX bikes. */
export function flexShiftCount(nBikes: number): number {
  return Math.min(FLEET_MAX_FLEX, Math.floor(clampFleetSize(nBikes) / 3));
}

/**
 * Deterministic plug-in hour per bike (no randomness: identical inputs must
 * give identical days). Bike 0 always takes the midday break; in Solaris
 * mode the flexible bikes also plug in midday instead of the evening.
 */
export function fleetPlugHours(nBikes: number, managed: boolean): number[] {
  const n = clampFleetSize(nBikes);
  const flex = managed ? flexShiftCount(n) : 0;
  const plugs: number[] = [FLEET_MIDDAY_PLUG_HRS];
  for (let i = 0; i < flex; i++) plugs.push(FLEET_FLEX_START_HRS + i * FLEET_FLEX_STEP_HRS);
  const evening = n - plugs.length;
  for (let k = 0; k < evening; k++) {
    const plug =
      evening === 1
        ? (FLEET_EVE_START_HRS + FLEET_EVE_END_HRS) / 2
        : FLEET_EVE_START_HRS + ((FLEET_EVE_END_HRS - FLEET_EVE_START_HRS) * k) / (evening - 1);
    plugs.push(plug);
  }
  return plugs;
}

/** Same sine daylight shape as the live profiles, scaled to the stage array. */
export function comparisonSolar(h: number, cloudy: boolean): number {
  const day = Math.max(0, Math.sin(((h - 6) / 12) * Math.PI));
  return COMPARISON_SOLAR_WP * day * (cloudy ? COMPARISON_CLOUD_FACTOR : 1);
}

function fmtHour(h: number): string {
  return `${String(Math.floor(h)).padStart(2, "0")}:00`;
}

/**
 * Run both modes on the e-boda stage day. Step: 1 minute.
 *
 * Metric bases (doc §4.2): daytime share and EV solar share are shares of
 * SERVED energy; peak-to-average is a ratio of REQUESTED demand (the doc
 * says "peak-to-average demand ratio"); the rest are physical outcomes.
 */
export function runComparisonWithFleet(opts: FleetOptions = {}): FleetComparisonResult {
  const bikes = clampFleetSize(opts.bikes ?? FLEET_DEFAULT_BIKES);
  const cloudy = opts.cloudy ?? false;
  const dtH = 1 / 60;
  const steps = 24 * 60;

  function simulate(managed: boolean): {
    m: MetricSet;
    hourlyServed: number[];
    hourlyRequested: number[];
    hourlySolar: number[];
    hourlyCommunity: number[];
  } {
    const plugs = fleetPlugHours(bikes, managed);
    const remaining = plugs.map(() => FLEET_KWH_PER_BIKE * 1000);
    let soc = COMPARISON_START_SOC;
    let servedDay = 0;
    let servedNight = 0;
    let curtailed = 0;
    let minSoc = 100;
    let throughput = 0;
    let evWh = 0;
    let evSolarWh = 0;
    let unservedCrit = 0;
    const hourlyServed = new Array<number>(24).fill(0);
    const hourlyRequested = new Array<number>(24).fill(0);
    const hourlySolar = new Array<number>(24).fill(0);
    const hourlyCommunity = new Array<number>(24).fill(0);

    for (let s = 0; s < steps; s++) {
      const h = s / 60;
      const solar = comparisonSolar(h, cloudy);
      const community = CLINIC_W + homesProfile(h) + shopsProfile(h, false);
      let active = 0;
      for (let i = 0; i < plugs.length; i++) {
        if (h >= plugs[i] && remaining[i] > 1e-9) active++;
      }
      const evReq = FLEET_CHARGER_W * active;
      const req: ZoneRequest = { clinic: CLINIC_W, homes: homesProfile(h), shops: shopsProfile(h, false), ev: evReq };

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

      if (active > 0 && a.ev > 0) {
        // Served EV power is shared evenly across plugged-in unfinished bikes.
        const share = (a.ev * dtH) / active;
        for (let i = 0; i < plugs.length; i++) {
          if (h >= plugs[i] && remaining[i] > 1e-9) remaining[i] = Math.max(0, remaining[i] - share);
        }
        const frac = served > 0 ? Math.min(1, solar / served) : 0;
        evWh += a.ev * dtH;
        evSolarWh += a.ev * frac * dtH;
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
      hourlyServed[bucket] += served * dtH; // Wh in this hour -> avg W
      hourlyRequested[bucket] += (community + evReq) * dtH;
      hourlySolar[bucket] += solar * dtH;
      hourlyCommunity[bucket] += community * dtH;
    }

    const total = servedDay + servedNight;
    const meanReq = hourlyRequested.reduce((x, y) => x + y, 0) / 24;
    return {
      m: {
        daytimeSharePct: total > 0 ? (servedDay / total) * 100 : 0,
        curtailedKwh: curtailed / 1000,
        peakAvgRatio: meanReq > 0 ? Math.max(...hourlyRequested) / meanReq : 0,
        maxDodPct: 100 - minSoc,
        fullCycles: throughput / COMPARISON_BATT_WH / 2,
        evSolarSharePct: evWh > 0 ? (evSolarWh / evWh) * 100 : 0,
        unservedCriticalKwh: unservedCrit / 1000,
      },
      hourlyServed,
      hourlyRequested,
      hourlySolar,
      hourlyCommunity,
    };
  }

  const s = simulate(true);
  const b = simulate(false);
  const peak: ComparisonDay[] = s.hourlyServed.map((v, i) => ({
    t: fmtHour(i),
    solaris: Math.round(v),
    baseline: Math.round(b.hourlyServed[i]),
  }));
  const toDay = (r: { hourlySolar: number[]; hourlyCommunity: number[]; hourlyRequested: number[] }): FleetDayPoint[] =>
    r.hourlySolar.map((v, i) => ({
      t: fmtHour(i),
      solar: Math.round(v),
      community: Math.round(r.hourlyCommunity[i]),
      total: Math.round(r.hourlyRequested[i]),
    }));
  // Forecast view reuses the representative day: demand + persistence baseline.
  const forecast = s.hourlyRequested.flatMap((v, i) =>
    [0, 15, 30, 45].map((m) => ({
      t: i + m / 60,
      demand: v,
      solar: s.hourlySolar[i],
      persistDemand: i === 0 ? v : s.hourlyRequested[i - 1],
    })),
  );
  const flex = flexShiftCount(bikes);
  return {
    solaris: s.m,
    baseline: b.m,
    peak,
    forecast,
    unmanagedDay: toDay(b),
    managedDay: toDay(s),
    assumptions: {
      bikes,
      kwhPerBike: FLEET_KWH_PER_BIKE,
      chargerW: FLEET_CHARGER_W,
      middayBikes: 1,
      flexShifted: flex,
      eveningBikesUnmanaged: bikes - 1,
      eveningBikesSolaris: bikes - 1 - flex,
      middayWindow: "11:30–14:30",
      eveningWindow: "17:00–19:30",
      batteryKwh: COMPARISON_BATT_WH / 1000,
      startSocPct: COMPARISON_START_SOC,
      solarKwp: COMPARISON_SOLAR_WP / 1000,
      cloudy,
    },
  };
}

/**
 * Zero-arg comparison for existing callers (useSolaris). Runs the stage day
 * at default settings (6 e-bodas, sunny).
 */
export function runComparison(): ComparisonResult {
  return runComparisonWithFleet({});
}
