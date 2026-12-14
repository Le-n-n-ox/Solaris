/** Shared simulation types. Pure data, no React. */

export type Lang = "en" | "sw" | "luo";

export interface ZoneRequest {
  clinic: number;
  homes: number;
  shops: number;
  ev: number;
}

export interface Allocation {
  clinic: number;
  homes: number;
  shops: number;
  ev: number;
  /** Power flowing INTO the battery (charge). Discharge is reported separately. */
  batteryCharge: number;
  /** Power flowing OUT of the battery this cycle (served load above solar). */
  dischargeW: number;
}

export interface DecisionEntry {
  /** Sim hour [0,24) when the decision was made. */
  t: number;
  headline: string;
  reason: string;
  action: string;
}

export type AlertLevel = "info" | "warn" | "crit";

export interface AlertItem {
  id: string;
  level: AlertLevel;
  message: string;
  t: number;
}

export type EvStatus = "idle" | "charging" | "throttled" | "delayed" | "done";

/** Narration state keys, ported from the prototype. */
export type StateKey =
  | "low"
  | "evfull"
  | "evthr"
  | "evdel"
  | "surplus"
  | "night"
  | "deficit"
  | "cloud"
  | "spike"
  | "ev";

export interface SimSnapshot {
  timeHrs: number;
  solarW: number;
  soc: number;
  req: ZoneRequest;
  alloc: Allocation;
  evStatus: EvStatus;
  /** Share of the current EV session energy that came from concurrent solar (0-100). */
  evSolarShare: number;
  /** Estimated minutes until the EV session completes, Infinity when delayed. */
  evEtaMin: number;
  sessionKwh: number;
  decisions: DecisionEntry[];
  alerts: AlertItem[];
  stateKey: StateKey;
  cloudActive: boolean;
  spikeActive: boolean;
  backendMode: "live" | "offline";
  history: HistoryPoint[];
}

export interface MetricSet {
  daytimeSharePct: number;
  curtailedKwh: number;
  peakAvgRatio: number;
  maxDodPct: number;
  fullCycles: number;
  evSolarSharePct: number;
  unservedCriticalKwh: number;
}

export interface HistoryPoint {
  t: number;
  solar: number;
  load: number;
}

export interface ForecastPoint {
  /** Minutes ahead of now (forecast horizon). */
  t: number;
  demand: number;
  solar: number;
  persistDemand: number;
}
