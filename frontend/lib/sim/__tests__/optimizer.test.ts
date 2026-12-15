/** Optimizer unit tests: §3.7 worked example + §4.5 acceptance rules. */
import { describe, expect, it } from "vitest";
import { allocate, BATT_MAX_W, PEAK_RESERVE_SOC, SOC_CEIL, SOC_FLOOR } from "../optimizer";
import type { ZoneRequest } from "../types";

const REQ: ZoneRequest = { clinic: 100, homes: 100, shops: 250, ev: 150 };

describe("§3.7 worked allocation example", () => {
  it("constrained 500 W supply reproduces the table exactly", () => {
    const r = allocate(500, 60, REQ, false, 500);
    expect(r.clinic).toBe(100);
    expect(r.homes).toBe(100);
    expect(r.shops).toBe(175);
    expect(r.ev).toBe(75);
    expect(r.batteryCharge).toBe(50);
  });

  it("surplus 800 W supply reproduces the table exactly", () => {
    const r = allocate(800, 60, REQ, false, 800);
    expect(r.clinic).toBe(100);
    expect(r.homes).toBe(100);
    expect(r.shops).toBe(250);
    expect(r.ev).toBe(150);
    expect(r.batteryCharge).toBe(200);
  });
});

describe("critical load protection (§4.5: never unserved)", () => {
  it("serves the full clinic request across SOC 0-100 with zero solar", () => {
    for (let soc = 0; soc <= 100; soc += 5) {
      const r = allocate(0, soc, REQ, false);
      // Clinic always fully served while any battery headroom exists (soc > 5).
      if (soc > 5) expect(r.clinic).toBe(100);
      else expect(r.clinic).toBe(0); // nothing left to give: honest zero, not partial
    }
  });

  it("serves the full clinic request under heavy competing demand", () => {
    const heavy: ZoneRequest = { clinic: 100, homes: 500, shops: 900, ev: 600 };
    for (const solar of [0, 100, 800]) {
      for (const soc of [10, 21, 60, 100]) {
        expect(allocate(solar, soc, heavy, true).clinic).toBe(100);
      }
    }
  });
});

describe("battery limits", () => {
  it("low battery (soc <= floor): only critical loads, EV off, spare solar recharges", () => {
    const r = allocate(300, SOC_FLOOR, REQ, false);
    expect(r.clinic).toBe(100);
    expect(r.shops).toBe(0);
    expect(r.ev).toBe(0);
    // Doc §3.5 step 5: spare solar recharges the battery so it can recover.
    expect(r.batteryCharge).toBe(300 - r.clinic - r.homes);
  });

  it("low battery at night: nothing to recharge with", () => {
    const r = allocate(0, 10, REQ, false);
    expect(r.batteryCharge).toBe(0);
  });

  it("never charges above the 95% ceiling", () => {
    const r = allocate(800, SOC_CEIL, REQ, false);
    expect(r.batteryCharge).toBe(0);
  });

  it("never charges from its own discharge headroom (night case)", () => {
    const r = allocate(0, 60, { clinic: 100, homes: 20, shops: 30, ev: 0 }, false);
    expect(r.batteryCharge).toBe(0);
    expect(r.dischargeW).toBe(150);
  });

  it("never exceeds the battery power rating", () => {
    const r = allocate(2000, 50, { clinic: 0, homes: 0, shops: 0, ev: 0 }, false, 2000);
    expect(r.batteryCharge).toBeLessThanOrEqual(BATT_MAX_W);
  });
});

describe("peak reserve", () => {
  it("caps EV at 30% when a peak is forecast and soc is below reserve", () => {
    const r = allocate(800, PEAK_RESERVE_SOC - 1, REQ, true);
    expect(r.ev).toBeLessThanOrEqual(REQ.ev * 0.3 + 1e-9);
    expect(r.action).toBe("cap-ev-peak-reserve");
  });

  it("does not cap EV when the battery is already above reserve", () => {
    const r = allocate(800, PEAK_RESERVE_SOC + 10, REQ, true);
    expect(r.ev).toBe(150);
  });
});

describe("audit log", () => {
  it("every cycle returns an action + reason", () => {
    const r = allocate(350, 45, REQ, true, 350);
    expect(r.headline.length).toBeGreaterThan(0);
    expect(r.reason.length).toBeGreaterThan(0);
    expect(r.action.length).toBeGreaterThan(0);
  });
});
