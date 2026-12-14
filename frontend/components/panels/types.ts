// Shared presentational types for dashboard panels. No logic, no fetching.
export type Lang = 'en' | 'sw' | 'luo';

export type ZoneRequest = {
  clinic: number;
  homes: number;
  shops: number;
  ev: number;
};

export type Allocation = {
  clinic: number;
  homes: number;
  shops: number;
  ev: number;
  batteryCharge: number;
  dischargeW: number;
};

export type DecisionEntry = {
  t: number;
  headline: string;
  reason: string;
  action: string;
};

export type AlertItem = {
  id: string;
  level: 'info' | 'warn' | 'crit';
  message: string;
  t: number;
};

export type EvStatus = 'idle' | 'charging' | 'throttled' | 'delayed' | 'done';

export type MetricSet = {
  daytimeSharePct: number;
  curtailedKwh: number;
  peakAvgRatio: number;
  maxDodPct: number;
  evSolarSharePct: number;
  unservedCriticalKwh: number;
};
