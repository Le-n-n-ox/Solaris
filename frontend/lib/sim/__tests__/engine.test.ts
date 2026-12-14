/** Engine + comparison tests: §4.5 scenarios and §4.2 metrics. */
import { describe, expect, it } from "vitest";
import {
  FLEET_DEFAULT_BIKES,
  fleetPlugHours,
  flexShiftCount,
  runComparison,
  runComparisonWithFleet,
  SimEngine,
} from "../engine";

function settle(engine: SimEngine, ticks = 5): void {
  for (let i = 0; i < ticks; i++) engine.tick(1);
}

describe("§4.5 scenario acceptance", () => {
  it("demand spike: clinic unaffected, EV/flexible reduced, alert raised", () => {
    const e = new SimEngine();
    e.timeHrs = 10;
    e.soc = 60;
    e.startEvSession();
    settle(e);
    const before = e.tick(1);
    e.trigger("spike");
    settle(e);
    const after = e.tick(1);
    expect(after.alloc.clinic).toBe(before.req.clinic);
    expect(after.alloc.ev).toBeLessThanOrEqual(before.alloc.ev);
    expect(after.alerts.some((a) => a.message.includes("spike"))).toBe(true);
  });

  it("cloud: EV throttled or delayed, battery protected above floor", () => {
    const e = new SimEngine();
    e.timeHrs = 12;
    e.soc = 40;
    e.startEvSession();
    settle(e);
    e.trigger("cloud");
    settle(e, 10);
    const s = e.tick(1);
    expect(s.alloc.ev).toBeLessThan(150);
    expect(s.soc).toBeGreaterThanOrEqual(20);
  });

  it("EV arrival: charging authorized/throttled/delayed with a reason", () => {
    const e = new SimEngine();
    e.timeHrs = 11;
    e.soc = 70;
    e.trigger("ev");
    settle(e);
    const s = e.tick(1);
    expect(["charging", "throttled", "delayed"]).toContain(s.evStatus);
    expect(s.decisions.length).toBeGreaterThan(0);
    expect(s.decisions[0].reason.length).toBeGreaterThan(0);
  });

  it("low battery: only critical loads served, EV off, alert raised", () => {
    const e = new SimEngine();
    e.timeHrs = 20;
    e.soc = 60;
    e.startEvSession();
    settle(e);
    e.trigger("lowbattery");
    settle(e);
    const s = e.tick(1);
    expect(s.alloc.clinic).toBe(s.req.clinic);
    expect(s.alloc.ev).toBe(0);
    expect(s.alloc.shops).toBe(0);
    expect(s.alerts.some((a) => a.level === "crit")).toBe(true);
  });
});

describe("§4.2 baseline vs Solaris comparison (e-boda stage day)", () => {
  it("runs both modes on identical hardware and reports all six metrics", () => {
    const c = runComparison();
    for (const m of [c.solaris, c.baseline]) {
      expect(Number.isFinite(m.daytimeSharePct)).toBe(true);
      expect(Number.isFinite(m.curtailedKwh)).toBe(true);
      expect(Number.isFinite(m.peakAvgRatio)).toBe(true);
      expect(Number.isFinite(m.maxDodPct)).toBe(true);
      expect(Number.isFinite(m.evSolarSharePct)).toBe(true);
      expect(Number.isFinite(m.unservedCriticalKwh)).toBe(true);
    }
    expect(c.peak).toHaveLength(24);
  });

  it("zero-arg runComparison() matches the default fleet run", () => {
    expect(runComparison()).toEqual(runComparisonWithFleet({}));
    expect(runComparisonWithFleet({}).assumptions.bikes).toBe(FLEET_DEFAULT_BIKES);
  });

  it("is deterministic: identical options give identical days", () => {
    expect(runComparisonWithFleet({ bikes: 6 })).toEqual(runComparisonWithFleet({ bikes: 6 }));
    expect(runComparisonWithFleet({ bikes: 9, cloudy: true })).toEqual(
      runComparisonWithFleet({ bikes: 9, cloudy: true }),
    );
  });

  it("echoes every sizing assumption for the panel", () => {
    const a = runComparisonWithFleet({ bikes: 6 }).assumptions;
    expect(a).toMatchObject({
      bikes: 6,
      kwhPerBike: 0.6,
      chargerW: 150,
      middayBikes: 1,
      flexShifted: 2,
      eveningBikesUnmanaged: 5,
      eveningBikesSolaris: 3,
      batteryKwh: 5,
      startSocPct: 60,
      solarKwp: 2,
      cloudy: false,
    });
  });

  it("schedules one midday bike plus staggered evening arrivals 17:00-19:30", () => {
    const un = fleetPlugHours(6, false);
    expect(un).toHaveLength(6);
    expect(un[0]).toBe(12);
    for (const p of un.slice(1)) {
      expect(p).toBeGreaterThanOrEqual(17);
      expect(p).toBeLessThanOrEqual(19.5);
    }
    // Solaris moves the flexible sessions into the midday surplus window.
    const man = fleetPlugHours(6, true);
    expect(man).toHaveLength(6);
    expect(man.filter((p) => p < 15)).toHaveLength(1 + flexShiftCount(6));
    expect(man.filter((p) => p >= 17)).toHaveLength(6 - 1 - flexShiftCount(6));
    expect(flexShiftCount(6)).toBe(2);
    expect(flexShiftCount(10)).toBe(3);
    expect(flexShiftCount(1)).toBe(0);
  });

  it("clamps the fleet slider to 1-10 bikes", () => {
    expect(runComparisonWithFleet({ bikes: 0 }).assumptions.bikes).toBe(1);
    expect(runComparisonWithFleet({ bikes: 99 }).assumptions.bikes).toBe(10);
    expect(runComparisonWithFleet({ bikes: 4.6 }).assumptions.bikes).toBe(5);
  });

  it("default sunny day: Solaris shifts load into midday and shaves the evening peak", () => {
    const c = runComparisonWithFleet({ bikes: 6 });
    expect(c.solaris.daytimeSharePct).toBeGreaterThan(c.baseline.daytimeSharePct);
    expect(c.solaris.evSolarSharePct).toBeGreaterThan(c.baseline.evSolarSharePct);
    expect(c.solaris.curtailedKwh).toBeLessThan(c.baseline.curtailedKwh);
    expect(c.solaris.peakAvgRatio).toBeLessThan(c.baseline.peakAvgRatio);
  });

  it("midday sun produces real surplus that is curtailed when unused", () => {
    const c = runComparisonWithFleet({ bikes: 6 });
    const noon = c.unmanagedDay[12];
    expect(noon.solar).toBeGreaterThan(noon.community * 2);
    expect(c.baseline.curtailedKwh).toBeGreaterThan(1);
    expect(c.solaris.curtailedKwh).toBeGreaterThan(1);
  });

  it("Solaris never leaves critical energy unserved (sunny and overcast)", () => {
    expect(runComparisonWithFleet({ bikes: 6 }).solaris.unservedCriticalKwh).toBe(0);
    expect(runComparisonWithFleet({ bikes: 6, cloudy: true }).solaris.unservedCriticalKwh).toBe(0);
  });

  it("shows honest ties as-is instead of faking a gap", () => {
    // Sunny day: both modes hit the same dawn battery minimum (same 400 W
    // power cap drains both stores alike), and neither sheds the clinic.
    const c = runComparisonWithFleet({ bikes: 6 });
    expect(Math.abs(c.solaris.maxDodPct - c.baseline.maxDodPct)).toBeLessThan(1e-6);
    expect(c.baseline.unservedCriticalKwh).toBe(0);
  });

  it("the gap grows with fleet size", () => {
    const small = runComparisonWithFleet({ bikes: 4 });
    const big = runComparisonWithFleet({ bikes: 10 });
    const curtGap = (r: typeof small) => r.baseline.curtailedKwh - r.solaris.curtailedKwh;
    const peakGap = (r: typeof small) => r.baseline.peakAvgRatio - r.solaris.peakAvgRatio;
    expect(curtGap(big)).toBeGreaterThan(curtGap(small));
    expect(peakGap(big)).toBeGreaterThan(peakGap(small));
    // Structural: more evening bikes means a taller unmanaged evening peak.
    const maxTotal = (r: typeof small) => Math.max(...r.unmanagedDay.map((p) => p.total));
    expect(maxTotal(big)).toBeGreaterThan(maxTotal(small));
  });

  it("overcast day: little to curtail, and the reserve gap shows instead", () => {
    const sunny = runComparisonWithFleet({ bikes: 6 });
    const over = runComparisonWithFleet({ bikes: 6, cloudy: true });
    expect(over.managedDay[12].solar).toBeLessThan(sunny.managedDay[12].solar);
    expect(over.baseline.curtailedKwh).toBeLessThan(0.25);
    expect(over.solaris.curtailedKwh).toBeLessThan(0.25);
    expect(over.baseline.maxDodPct).toBeGreaterThan(sunny.baseline.maxDodPct);
    // Unmanaged drains the store to zero and sheds the clinic; Solaris holds
    // the 20% floor and keeps the clinic served.
    expect(over.baseline.maxDodPct).toBeGreaterThan(99.9);
    expect(over.solaris.maxDodPct).toBeLessThan(99.9);
    expect(over.baseline.unservedCriticalKwh).toBeGreaterThan(0);
  });

  it("emits two 24 h Figure-1 days: solar area + community + load+EV", () => {
    const c = runComparisonWithFleet({ bikes: 6 });
    for (const day of [c.unmanagedDay, c.managedDay]) {
      expect(day).toHaveLength(24);
      for (const p of day) {
        expect(Number.isFinite(p.solar)).toBe(true);
        expect(Number.isFinite(p.community)).toBe(true);
        expect(Number.isFinite(p.total)).toBe(true);
        expect(p.total).toBeGreaterThanOrEqual(p.community);
      }
    }
    // Same sun and same community in both charts; only EV timing differs.
    for (let i = 0; i < 24; i++) {
      expect(c.managedDay[i].solar).toBe(c.unmanagedDay[i].solar);
      expect(c.managedDay[i].community).toBe(c.unmanagedDay[i].community);
    }
    // The scheduling shift is visible: Solaris peaks midday, unmanaged at night.
    const manPeak = c.managedDay.reduce((a, b) => (b.total > a.total ? b : a));
    const unPeak = c.unmanagedDay.reduce((a, b) => (b.total > a.total ? b : a));
    expect(Number.parseInt(manPeak.t, 10)).toBeLessThan(17);
    expect(Number.parseInt(unPeak.t, 10)).toBeGreaterThanOrEqual(17);
  });
});
