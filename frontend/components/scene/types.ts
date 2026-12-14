// Local view-model types for the 3D scene (pure view of SimSnapshot).
// The parent will later swap this import to lib/sim/types; keep shapes identical.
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

export type StateKey =
  | 'low'
  | 'evfull'
  | 'evthr'
  | 'evdel'
  | 'surplus'
  | 'night'
  | 'deficit'
  | 'cloud'
  | 'spike'
  | 'ev';

export type HistoryPoint = {
  t: number;
  solar: number;
  load: number;
};

export type SimSnapshot = {
  timeHrs: number;
  solarW: number;
  soc: number;
  req: ZoneRequest;
  alloc: Allocation;
  evStatus: EvStatus;
  evSolarShare: number;
  evEtaMin: number;
  sessionKwh: number;
  decisions: DecisionEntry[];
  alerts: AlertItem[];
  stateKey: StateKey;
  cloudActive: boolean;
  spikeActive: boolean;
  backendMode: 'live' | 'offline';
  history: HistoryPoint[];
};
