/** Engine + comparison tests: §4.5 scenarios and §4.2 metrics. */
import { describe, expect, it } from "vitest";
import { runComparison, SimEngine } from "../engine";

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

describe("§4.2 baseline vs Solaris comparison", () => {
  it("runs both modes on identical profiles and reports all six metrics", () => {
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

  it("Solaris never leaves critical energy unserved", () => {
    expect(runComparison().solaris.unservedCriticalKwh).toBe(0);
  });

  it("Solaris beats unmanaged on every §4.2 metric (or ties)", () => {
    const c = runComparison();
    expect(c.solaris.daytimeSharePct).toBeGreaterThanOrEqual(c.baseline.daytimeSharePct);
    expect(c.solaris.curtailedKwh).toBeLessThanOrEqual(c.baseline.curtailedKwh + 1e-9);
    expect(c.solaris.peakAvgRatio).toBeLessThanOrEqual(c.baseline.peakAvgRatio);
    expect(c.solaris.maxDodPct).toBeLessThanOrEqual(c.baseline.maxDodPct);
    expect(c.solaris.evSolarSharePct).toBeGreaterThanOrEqual(c.baseline.evSolarSharePct);
    expect(c.solaris.unservedCriticalKwh).toBeLessThanOrEqual(c.baseline.unservedCriticalKwh);
  });
});
