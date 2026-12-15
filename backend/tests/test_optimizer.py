"""Optimizer tests: section 3.7 worked example, floors/ceiling/peak, fuzz."""

import random

from app.optimizer import (
    BATT_MAX_W,
    CLINIC_FLOOR,
    PEAK_RESERVE_SOC,
    SOC_CEIL,
    SOC_FLOOR,
    allocate,
)

REQ = {"clinic": 100.0, "homes": 100.0, "shops": 250.0, "ev": 150.0}


def served_tuple(a):
    return (a["clinic"], a["homes"], a["shops"], a["ev"], a["battery_charge"])


def test_table_constrained_500_exact():
    a = allocate(500, 60, REQ, False, supply_cap=500)
    assert served_tuple(a) == (100, 100, 175, 75, 50)


def test_table_surplus_800_exact():
    a = allocate(800, 60, REQ, False, supply_cap=800)
    assert served_tuple(a) == (100, 100, 250, 150, 200)


def test_table_keys_and_headline():
    a = allocate(500, 60, REQ, False, supply_cap=500)
    assert set(a) == {"clinic", "homes", "shops", "ev", "battery_charge",
                      "discharge_w", "action", "headline", "reason"}
    assert a["headline"] and a["reason"]


def test_floor_sheds_noncritical():
    for soc in (0, 5, 10, 19.9, 20.0):
        a = allocate(500, soc, REQ)
        assert (a["shops"], a["ev"]) == (0, 0), soc
        # Doc §3.5 step 5: spare solar after critical loads recharges the battery,
        # so a low battery recovers instead of staying stuck below the floor.
        spare = 500 - a["clinic"] - a["homes"]
        assert a["battery_charge"] == min(spare, 400), soc
        assert a["discharge_w"] == 0, soc


def test_floor_at_night_does_not_charge():
    a = allocate(0, 10, REQ)
    assert (a["shops"], a["ev"], a["battery_charge"]) == (0, 0, 0)


def test_just_above_floor_serves_again():
    a = allocate(800, SOC_FLOOR + 0.1, REQ)
    assert a["shops"] > 0 and a["ev"] > 0


def test_ceiling_stops_charging_but_serves_loads():
    a = allocate(800, SOC_CEIL, REQ)
    assert a["battery_charge"] == 0
    assert (a["clinic"], a["homes"], a["shops"], a["ev"]) == (100, 100, 250, 150)


def test_peak_reserve_limits_ev_to_30pct():
    plain = allocate(800, 60, REQ, False, supply_cap=800)
    peak = allocate(800, 60, REQ, True, supply_cap=800)
    assert peak["ev"] == REQ["ev"] * 0.3 == 45
    assert peak["battery_charge"] == plain["battery_charge"] + (150 - 45) == 305


def test_peak_reserve_inactive_above_reserve_soc():
    a = allocate(800, PEAK_RESERVE_SOC, REQ, True, supply_cap=800)
    assert a["ev"] == 150


def test_discharge_covers_shortfall():
    a = allocate(100, 60, REQ)  # night-ish: 100 W solar, battery headroom
    served = a["clinic"] + a["homes"] + a["shops"] + a["ev"]
    assert a["discharge_w"] == max(0.0, served - 100)


def test_charge_never_from_battery_at_night():
    a = allocate(0, 60, REQ)
    assert a["battery_charge"] == 0


def test_clinic_never_unserved_fuzz():
    rng = random.Random(7)
    for soc in range(0, 101):
        for solar in (0, 25, 50, 100, 200, 400, 800):
            req = {
                "clinic": rng.choice([0, 20, 50, 100, 150, 300]),
                "homes": rng.uniform(0, 200),
                "shops": rng.uniform(0, 400),
                "ev": rng.choice([0, 150]),
            }
            avail = solar + (BATT_MAX_W if soc > CLINIC_FLOOR else 0)
            a = allocate(solar, soc, req, rng.choice([True, False]))
            assert a["clinic"] == min(req["clinic"], avail), (soc, solar, req)
            if req["clinic"] <= avail:
                assert a["clinic"] == req["clinic"]


def test_zero_solar_dead_battery_serves_nothing():
    a = allocate(0, 0, REQ)
    assert served_tuple(a) == (0, 0, 0, 0, 0)
    assert a["discharge_w"] == 0
