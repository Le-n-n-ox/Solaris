/**
 * Priority-weighted optimizer implementing doc §3.5 verbatim.
 * Must match backend/app/optimizer.py exactly (same rules, same numbers).
 */
import type { Allocation, ZoneRequest } from "./types";

export const PRI = { clinic: 100, homes: 80, shops: 60, ev: 50, flexible: 30 } as const;
export const SOC_FLOOR = 20;
export const SOC_CEIL = 95;
export const CLINIC_FLOOR = 5;
export const PEAK_RESERVE_SOC = 70;
export const BATT_CAP_WH = 2000;
export const BATT_MAX_W = 400;

export interface OptimizerResult extends Allocation {
  headline: string;
  reason: string;
  action: string;
}

export function allocate(
  solarW: number,
  soc: number,
  req: ZoneRequest,
  peakSoon: boolean,
  supplyCap = Number.POSITIVE_INFINITY,
): OptimizerResult {
  const S = Math.min(solarW + (soc > SOC_FLOOR ? BATT_MAX_W : 0), supplyCap);
  const clinicAvail = solarW + (soc > CLINIC_FLOOR ? BATT_MAX_W : 0);

  const clinic = Math.min(req.clinic, clinicAvail);
  const r1 = S - clinic;
  const homes = Math.min(req.homes, Math.max(0, r1));
  const r2 = r1 - homes;
  const R = Math.max(0, r2);

  let shops = 0;
  let ev = 0;
  let charge = 0;
  let headline: string;
  let reason: string;
  let action: string;

  if (soc <= SOC_FLOOR) {
    // Doc §3.5 step 5: spare solar after critical loads recharges the battery (clamped below),
    // so a low battery recovers instead of staying stuck below the floor.
    charge = R;
    action = "shed-non-critical";
    if (solarW > clinic + homes + 1) {
      headline = "Low battery — recharging from solar, critical loads only";
      reason = `Battery at ${soc.toFixed(0)}% (floor ${SOC_FLOOR}%). Shops and EV stay off while spare solar recharges the battery; the clinic stays served.`;
    } else {
      headline = "Low battery — critical loads only";
      reason = `Battery at ${soc.toFixed(0)}% (floor ${SOC_FLOOR}%). Shops and EV charging are off; the clinic stays served.`;
    }
  } else if (R >= req.shops + req.ev) {
    shops = req.shops;
    ev = req.ev;
    charge = soc >= SOC_CEIL ? 0 : R - shops - ev;
    // "Supply-adequate" is not the same as "solar surplus": at dawn the
    // battery covers the shortfall, so say so honestly.
    const genuine = solarW > clinic + homes + shops + ev + 1;
    if (req.ev > 0 && ev >= req.ev) {
      if (genuine) {
        headline = "Solar surplus — EV charging fully";
        reason = "Midday surplus covers all zones; extra solar charges the battery.";
      } else {
        headline = "All loads served — battery supporting EV";
        reason = "Supply covers every zone with battery support; the clinic stays protected.";
      }
      action = "charge-ev-full";
    } else if (genuine) {
      headline = "All loads served — surplus to battery";
      reason = "Supply covers every zone; remaining solar charges the battery.";
      action = "serve-all";
    } else {
      headline = "All loads served — battery supporting";
      reason = "Supply covers every zone with battery support; the clinic stays protected.";
      action = "serve-all";
    }
    if (soc >= SOC_CEIL && charge === 0 && R - shops - ev > 1) {
      headline = "Battery full — solar curtailed";
      reason = "Battery reached 95% ceiling; excess solar has nowhere to go.";
      action = "curtail";
    }
  } else {
    ev = Math.min(req.ev * 0.5, R);
    const reserve = Math.min(0.1 * S, Math.max(0, R - ev));
    shops = Math.max(0, R - ev - reserve);
    charge = soc >= SOC_CEIL ? 0 : reserve;
    headline = "Supply shortage — flexible loads throttled";
    reason = `Supply ${Math.round(S)} W below demand; EV throttled to 50%, shops share the rest, clinic protected.`;
    action = "throttle-flexible";
  }

  if (peakSoon && soc < PEAK_RESERVE_SOC && ev > 0) {
    const capped = Math.min(ev, req.ev * 0.3);
    const freed = ev - capped;
    if (freed > 0) {
      ev = capped;
      charge += freed;
      headline = "EV capped — preserving battery for the evening peak";
      reason = `Peak forecast within 60 min and battery at ${soc.toFixed(0)}%; EV capped at 30% so stored energy covers the peak.`;
      action = "cap-ev-peak-reserve";
    }
  }

  // The battery can only charge from genuine solar surplus (never from
  // its own discharge headroom), and never above its power rating.
  charge = Math.min(charge, BATT_MAX_W, Math.max(0, solarW - (clinic + homes + shops + ev)));

  const dischargeW = Math.max(0, clinic + homes + shops + ev - solarW);
  return { clinic, homes, shops, ev, batteryCharge: charge, dischargeW, headline, reason, action };
}
