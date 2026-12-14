/** Solar + load profiles. Must match backend/app/profiles.py exactly. */

export const PEAK_SOLAR_W = 800;

export function solarProfile(hour: number, cloud: boolean): number {
  const day = Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI));
  return PEAK_SOLAR_W * day * (cloud ? 0.25 : 1);
}

export function homesProfile(hour: number): number {
  if (hour >= 18 && hour < 23) return 100;
  if (hour >= 6 && hour < 18) return 40;
  return 20;
}

export function shopsProfile(hour: number, spike: boolean): number {
  const base = hour >= 8 && hour < 19 ? 250 : 30;
  return base * (spike ? 1.6 : 1);
}

export const CLINIC_W = 100;
export const EV_REQ_W = 150;
export const EV_SESSION_WH = 300;

/** Evening peak window used for the peak-reserve forecast check. */
export function peakForecastWithin60Min(hour: number): boolean {
  // Peak block 17:00-23:00; "within 60 min" covers 16:00-23:00.
  return hour >= 16 && hour < 23;
}
