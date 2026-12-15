"""Solaris Grid AI power allocator (pure functions, stdlib only).

Implements the doc section 3.5 allocation rules verbatim. This module must
produce identical results to the frontend TypeScript port
(frontend/lib/sim/optimizer.ts); both are tested against the section 3.7
worked-example table.

Available supply S = solar_w + BATT_MAX_W (battery headroom) whenever the
battery state of charge is above the floor, optionally capped by supply_cap.
Charging is clamped to genuine solar surplus. Priority order:
clinic (100) > homes (80) > shops (60) > EV (50) > flexible (30).
"""

from __future__ import annotations

from typing import Mapping

# Priority weights (highest first).
PRI_CLINIC = 100
PRI_HOMES = 80
PRI_SHOPS = 60
PRI_EV = 50
PRI_FLEX = 30

# Battery limits (% SOC unless noted).
SOC_FLOOR = 20.0
SOC_CEIL = 95.0
CLINIC_FLOOR = 5.0
PEAK_RESERVE_SOC = 70.0
BATT_CAP_WH = 2000.0
BATT_MAX_W = 400.0


def _r(x: float) -> float:
    """Round allocator outputs so binary float noise never leaks to callers."""
    return round(float(x), 6)


def allocate(
    solar_w: float,
    soc: float,
    req: Mapping[str, float],
    peak_soon: bool = False,
    supply_cap: float | None = None,
) -> dict:
    """Allocate available power across zones.

    Args:
        solar_w: current solar output in watts.
        soc: battery state of charge in percent.
        req: requested watts per zone with keys clinic, homes, shops, ev.
        peak_soon: True when a demand peak is forecast within 60 minutes.
        supply_cap: optional cap on total available supply S (used by the
            section 3.7 worked-example tests, where "supply" is S itself).

    Returns:
        Dict with served watts per zone plus battery_charge, discharge_w,
        headline and reason.
    """
    solar_w = float(solar_w)
    soc = float(soc)
    clinic_req = float(req["clinic"])
    homes_req = float(req["homes"])
    shops_req = float(req["shops"])
    ev_req = float(req["ev"])

    batt_headroom = BATT_MAX_W if soc > SOC_FLOOR else 0.0
    clinic_batt = BATT_MAX_W if soc > CLINIC_FLOOR else 0.0
    s = solar_w + batt_headroom
    if supply_cap is not None:
        s = min(s, float(supply_cap))
    clinic_avail = solar_w + clinic_batt

    clinic = min(clinic_req, clinic_avail)
    r1 = s - clinic
    homes = min(homes_req, max(0.0, r1))
    r2 = r1 - homes
    r = max(0.0, r2)

    if soc <= SOC_FLOOR:
        shops = 0.0
        ev = 0.0
        # Doc §3.5 step 5: any solar left after critical loads recharges the battery,
        # so a low battery recovers instead of staying stuck below the floor.
        charge = r
        action = "shed-non-critical"
        if solar_w > clinic + homes + 1:
            headline = "Low battery — recharging from solar, critical loads only"
            reason = (
                f"Battery SOC {soc:.0f}% is at or below the {SOC_FLOOR:.0f}% floor: shops and EV charging "
                "stay shed while spare solar recharges the battery; the clinic and homes are served."
            )
        else:
            headline = "Low battery — critical loads only"
            reason = (
                f"Battery SOC {soc:.0f}% is at or below the {SOC_FLOOR:.0f}% floor, "
                "so shops and EV charging are shed to protect reserves for the clinic and homes."
            )
    elif r >= shops_req + ev_req:
        shops = shops_req
        ev = ev_req
        charge = 0.0 if soc >= SOC_CEIL else r - shops - ev
        action = "charge-ev-full" if ev_req > 0 and ev >= ev_req else "serve-all"
        if soc >= SOC_CEIL and (r - shops - ev) > 1:
            action = "curtail"
        served_now = clinic + homes + shops + ev
        genuine = solar_w > served_now + 1
        if genuine:
            headline = "All loads served — charging battery"
            reason = (
                f"Supply {s:.0f} W covers total demand {served_now:.0f} W; "
                f"surplus {charge:.0f} W charges the battery."
            )
        else:
            headline = "All loads served — battery supporting"
            reason = (
                f"Supply {s:.0f} W covers total demand {served_now:.0f} W "
                "with battery support; the clinic stays protected."
            )
        if soc >= SOC_CEIL:
            reason = (
                f"Supply {s:.0f} W covers total demand; the battery is full "
                f"(SOC {soc:.0f}% at ceiling {SOC_CEIL:.0f}%), so surplus solar is curtailed."
            )
    else:
        ev = min(ev_req * 0.5, r)
        reserve = min(0.10 * s, max(0.0, r - ev))
        shops = max(0.0, r - ev - reserve)
        charge = 0.0 if soc >= SOC_CEIL else reserve
        action = "throttle-flexible"
        headline = "Constrained supply — EV throttled, shops partial"
        reason = (
            f"Supply {s:.0f} W cannot cover shops ({shops_req:.0f} W) and EV ({ev_req:.0f} W) "
            f"after critical loads; EV throttled to {ev:.0f} W and {charge:.0f} W held in reserve."
        )
        if soc >= SOC_CEIL:
            reason += " Battery is full, so no reserve is charged."

    if peak_soon and soc < PEAK_RESERVE_SOC:
        cap = ev_req * 0.3
        freed = ev - min(ev, cap)
        if freed > 0:
            ev -= freed
            charge += freed
            action = "cap-ev-peak-reserve"
            headline = "Peak expected soon — EV limited to preserve battery"
            reason += (
                f" A demand peak is forecast within 60 minutes and SOC {soc:.0f}% is below "
                f"{PEAK_RESERVE_SOC:.0f}%, so EV charging is further limited to 30% of request."
            )

    served_total = clinic + homes + shops + ev
    # Clamp charging to genuine solar surplus so the battery can never
    # "charge" from its own discharge headroom (e.g. at night).
    charge = min(charge, BATT_MAX_W, max(0.0, solar_w - served_total))
    discharge_w = max(0.0, served_total - solar_w)

    return {
        "clinic": _r(clinic),
        "homes": _r(homes),
        "shops": _r(shops),
        "ev": _r(ev),
        "battery_charge": _r(charge),
        "discharge_w": _r(discharge_w),
        "action": action,
        "headline": headline,
        "reason": reason,
    }
