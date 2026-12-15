"""Solaris Grid AI - unmanaged vs Solaris-managed comparison on identical profiles.

Implements the priority-weighted optimizer from the project documentation (Sec 3.5)
and reports the six validation metrics (Sec 4.2) across four scenarios.

SCALE: scaled mini-grid model sized to its ~10 kWh/day load: 2 kWp solar, 8 kWh battery,
300 W per EV charger (daily demand ~10 kWh vs ~13 kWh/day solar).
This is a SIMULATION. It is not a field result and not the 10-30 W hardware prototype.

Run:  python 02_compare.py   ->  results/compare_metrics.csv
"""
from pathlib import Path
import numpy as np
import pandas as pd

RESULTS_DIR = Path(__file__).resolve().parent / "results"

DT, CAP, FLOOR, MAXS, EVMAX, PV = 0.1, 8000.0, 0.20, 0.95, 300.0, 2000.0   # h, Wh, frac, frac, W, W
BDIS, BCHG = 1500.0, 1200.0     # battery max discharge / charge power (W)
LOADS = ["clinic", "water", "homes", "shops"]
CRIT = ["clinic", "water"]
g = lambda h, m, s: np.exp(-((h - m) ** 2) / (2 * s * s))

SCEN = {  # name: (cloud window, spike window, EV energy multiplier)
    "Normal day": (None, None, 1.0),
    "Cloud cover (11-15h)": ((11, 15), None, 1.0),
    "Demand spike (12-14h)": (None, (12, 14), 1.0),
    "EV surge (3x)": (None, None, 3.0),
}


def demand(h, spike):
    s = spike is not None and spike[0] <= h < spike[1]
    return {
        "clinic": 100.0,
        "water": 90.0 if 8 <= h < 16 else 15.0,
        "homes": (50 + 170 * g(h, 19.5, 1.6) + 40 * g(h, 6.8, .8)) * (1.2 if s else 1),
        "shops": (30 + 220 * g(h, 12.5, 3) * (1.0 if 6 < h < 19 else 0.3)) * (1.9 if s else 1),
    }


def solar(h, cloud):
    c = 0.3 if cloud and cloud[0] <= h < cloud[1] else 1.0
    return PV * max(0.0, np.sin(np.pi * (h - 6) / 12)) ** 1.2 * c


class Run:
    def __init__(self):
        self.soc, self.need = 0.6 * CAP, 0.0
        self.m = dict(e=0., day=0., pk=0., cu=0., uc=0., ev=0., evs=0., dis=0., minsoc=self.soc, n=0., evepk=0.)

    def acct(self, h, w, q, s, dis, cu):
        sv = sum(w[k] for k in LOADS) + w["ev"]
        m = self.m
        m["e"] += sv * DT; m["n"] += DT; m["pk"] = max(m["pk"], sv)
        if 9 <= h < 16: m["day"] += sv * DT
        if 17 <= h < 22: m["evepk"] = max(m["evepk"], sv)
        m["cu"] += cu * DT; m["dis"] += dis * DT
        m["uc"] += sum(q[k] - w[k] for k in CRIT) * DT
        m["ev"] += w["ev"] * DT; m["evs"] += min(w["ev"], max(0.0, s - (sv - w["ev"]))) * DT
        m["minsoc"] = min(m["minsoc"], self.soc)


def step_unmanaged(r, h, req, s):
    ew = min(EVMAX, r.need / DT)
    q = {**req, "ev": ew}; tot = sum(q.values())
    dis = max(0.0, min(tot - s, BDIS, (r.soc - 0.05 * CAP) / DT))
    f = min(1.0, (s + dis) / tot)
    chg = cu = 0.0
    if s > tot:
        chg = min(s - tot, BCHG, (MAXS * CAP - r.soc) / DT); cu = s - tot - chg
    r.soc = float(np.clip(r.soc + (chg - dis) * DT, 0.05 * CAP, MAXS * CAP)); r.need -= ew * f * DT
    r.acct(h, {k: v * f for k, v in q.items()}, q, s, dis, cu)


def step_solaris(r, h, req, s):
    peak = 17 <= h < 21.5
    ereq = min(EVMAX, r.need / DT)
    b_avail = max(0.0, min(BDIS, (r.soc - FLOOR * CAP) / DT))    # above the 20% floor
    b_crit = max(0.0, min(BDIS, (r.soc - 0.05 * CAP) / DT))      # reserve usable only for critical loads
    w = {}
    cs = min(req["clinic"] + req["water"], s + b_crit)             # 1) critical loads always first
    w["clinic"] = min(req["clinic"], cs); w["water"] = min(req["water"], cs - w["clinic"])
    rem = max(0.0, s + b_avail - w["clinic"] - w["water"])
    w["homes"] = min(req["homes"], rem); rem -= w["homes"]        # 2) households, then businesses
    w["shops"] = min(req["shops"], rem)
    t0 = sum(w.values()); sur = max(0.0, s - t0)
    ew = 0.0                                                       # 4) EV is flexible
    if sur > 0: ew = min(ereq, sur)                                # absorb solar surplus
    elif (not peak) and 7 < h < 17 and r.soc > 0.8 * CAP: ew = min(ereq, 120.0)   # stored solar, no peak ahead
    elif h >= 21.5 and r.soc > 0.55 * CAP: ew = min(ereq, 100.0)   # overnight trickle if battery is healthy
    w["ev"] = ew
    dis = max(0.0, t0 + ew - s)
    chg = min(max(0.0, sur - ew), BCHG, (MAXS * CAP - r.soc) / DT)  # 5) battery charges from remainder
    cu = max(0.0, sur - ew - chg)
    r.soc = float(np.clip(r.soc + (chg - dis) * DT, 0.05 * CAP, MAXS * CAP)); r.need -= ew * DT
    r.acct(h, w, {**req, "ev": ereq}, s, dis, cu)


def simulate(scn, days=3):
    cloud, spike, evx = SCEN[scn]
    out = {}
    for mode, fn in (("Unmanaged", step_unmanaged), ("Solaris", step_solaris)):
        r = Run()
        for d in range(days):
            last = d == days - 1
            if last:
                r.m = dict(e=0., day=0., pk=0., cu=0., uc=0., ev=0., evs=0., dis=0., minsoc=r.soc, n=0., evepk=0.)  # report last day only
            for i in range(int(24 / DT)):
                h = i * DT
                for a, wh in ((7.5, 900.0), (17.5, 1500.0)):
                    if h - DT < a <= h: r.need += wh * evx
                fn(r, h, demand(h, spike), solar(h, cloud))
        m = r.m
        out[mode] = {
            "Daytime load share (9-16h) %": 100 * m["day"] / m["e"],
            "Curtailed solar (Wh)": m["cu"],
            "Peak-to-average ratio": m["pk"] / (m["e"] / m["n"]),
            "Evening peak load 17-22h (W)": m["evepk"],
            "Battery max depth of discharge %": 100 * (1 - m["minsoc"] / CAP),
            "Battery equivalent cycles": m["dis"] / CAP,
            "Solar share of EV charging %": 100 * m["evs"] / m["ev"] if m["ev"] > 1 else float("nan"),
            "Unserved critical load (Wh)": m["uc"],
            "EV energy delivered (Wh)": m["ev"],
            "EV backlog at day end (Wh)": r.need,
        }
    return out


def main():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    rows = []
    for scn in SCEN:
        res = simulate(scn)
        for metric in res["Solaris"]:
            rows.append({"scenario": scn, "metric": metric,
                         "Unmanaged": round(res["Unmanaged"][metric], 2), "Solaris": round(res["Solaris"][metric], 2)})
    df = pd.DataFrame(rows)
    df.to_csv(RESULTS_DIR / "compare_metrics.csv", index=False)
    for scn, grp in df.groupby("scenario", sort=False):
        print(f"\n== {scn} ==\n" + grp.drop(columns="scenario").to_string(index=False))


if __name__ == "__main__":
    main()
