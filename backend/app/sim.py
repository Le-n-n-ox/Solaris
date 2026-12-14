"""Background simulation engine.

Ticks every 2 s, generating readings (as if from the ESP32) through the same
optimizer the API serves. Holds scenario timers (cloud/spike/ev/lowbattery),
a decision log, alerts and the shared state object.
"""

from __future__ import annotations

import asyncio
import time
from collections import deque
from typing import Any

from . import optimizer as opt
from . import profiles as prof
from . import store

TICK_SECONDS = 2
SIM_MINUTES_PER_TICK = 6
CLOUD_TICKS = 30
SPIKE_TICKS = 30
START_MINUTES = 9 * 60

VALID_SCENARIOS = ("cloud", "spike", "ev", "lowbattery")


class SimState:
    """Mutable shared simulation state (single asyncio loop)."""

    def __init__(self) -> None:
        self.decision_log: deque = deque(maxlen=200)
        self.alerts: deque = deque(maxlen=100)
        self.history: deque = deque(maxlen=3600)
        self.reset()

    def reset(self) -> None:
        self.tick_count = 0
        self.sim_minutes = START_MINUTES
        self.soc = 60.0
        self.cloud_ticks = 0
        self.spike_ticks = 0
        self.ev = {
            "active": False,
            "delivered_wh": 0.0,
            "session_wh": prof.EV_SESSION_WH,
            "state": "idle",
            "solar_share_pct": 100.0,
        }
        self.ev_session_id: int | None = None
        self.decision_log.clear()
        self.alerts.clear()
        self.history.clear()
        self.current: dict[str, Any] = {}
        self._last_alert: dict[str, int] = {}

    # -- scenarios ------------------------------------------------------
    def active_scenarios(self) -> dict[str, Any]:
        return {
            "cloud": self.cloud_ticks > 0,
            "spike": self.spike_ticks > 0,
            "ev": bool(self.ev["active"]),
            "lowbattery": self.soc <= opt.SOC_FLOOR,
        }

    def trigger(self, name: str) -> dict[str, Any]:
        if name == "cloud":
            self.cloud_ticks = CLOUD_TICKS
        elif name == "spike":
            self.spike_ticks = SPIKE_TICKS
        elif name == "ev":
            self.start_ev()
        elif name == "lowbattery":
            self.soc = 15.0
        else:
            raise ValueError(f"unknown scenario: {name}")
        return {"scenario": name, "status": "triggered",
                "active": self.active_scenarios()}

    def start_ev(self, session_wh: float = prof.EV_SESSION_WH) -> dict[str, Any]:
        self.ev = {
            "active": True,
            "delivered_wh": 0.0,
            "session_wh": float(session_wh),
            "state": "charging",
            "solar_share_pct": 100.0,
        }
        try:
            self.ev_session_id = store.start_ev_session()
        except Exception:
            self.ev_session_id = None
        return dict(self.ev)

    def stop_ev(self, state: str = "stopped") -> dict[str, Any]:
        self.ev["active"] = False
        self.ev["state"] = state
        if self.ev_session_id is not None:
            try:
                store.update_ev_session(
                    self.ev_session_id, float(self.ev["delivered_wh"]),
                    state, float(self.ev["solar_share_pct"]), time.time())
            except Exception:
                pass
            self.ev_session_id = None
        return dict(self.ev)

    # -- tick -----------------------------------------------------------
    def _alert(self, kind: str, message: str, level: str = "info") -> None:
        if self.tick_count - self._last_alert.get(kind, -1000) < 15:
            return
        self._last_alert[kind] = self.tick_count
        entry = {"ts": time.time(), "tick": self.tick_count, "kind": kind,
                 "message": message, "level": level}
        self.alerts.append(entry)
        try:
            store.insert_alert(entry["ts"], kind, message, level)
        except Exception:
            pass

    def tick(self) -> dict[str, Any]:
        self.tick_count += 1
        hour = (self.sim_minutes / 60.0) % 24
        cloud = self.cloud_ticks > 0
        spike = self.spike_ticks > 0
        if self.cloud_ticks > 0:
            self.cloud_ticks -= 1
        if self.spike_ticks > 0:
            self.spike_ticks -= 1

        solar = prof.solar_power(hour, cloud)
        req = {
            "clinic": prof.clinic_load(),
            "homes": prof.homes_load(hour),
            "shops": prof.shops_load(hour, spike),
            "ev": prof.EV_REQUEST_W if self.ev["active"] else 0.0,
        }
        peak_soon = 16.0 <= hour < 23.0
        alloc = opt.allocate(solar, self.soc, req, peak_soon)

        dt_h = SIM_MINUTES_PER_TICK / 60.0
        self.soc = min(100.0, max(0.0, self.soc + (
            alloc["battery_charge"] - alloc["discharge_w"])
            * dt_h / opt.BATT_CAP_WH * 100.0))

        if self.ev["active"]:
            served = alloc["ev"]
            self.ev["delivered_wh"] += served * dt_h
            if self.ev["delivered_wh"] >= self.ev["session_wh"]:
                self.ev["delivered_wh"] = self.ev["session_wh"]
                self.stop_ev("complete")
            elif req["ev"] > 0 and served >= req["ev"] * 0.95:
                self.ev["state"] = "charging"
            elif served > 0:
                self.ev["state"] = "throttled"
            else:
                self.ev["state"] = "delayed"
            solar_share = min(1.0, solar / max(1.0, served)) if served > 0 else 1.0
            self.ev["solar_share_pct"] = round(solar_share * 100.0, 1)

        unserved = sum(req[z] - alloc[z] for z in ("clinic", "homes", "shops", "ev"))
        if self.soc <= opt.SOC_FLOOR:
            self._alert("low_soc",
                        f"Battery SOC {self.soc:.0f}% at/below floor — "
                        "non-critical loads shed.", "warning")
        if unserved > 1.0:
            self._alert("overload",
                        f"{unserved:.0f} W of demand unserved — lower-priority loads shed.",
                        "warning")
        if cloud:
            self._alert("cloud", "Cloud cover — solar output reduced to 25%.")
        if spike:
            self._alert("spike", "Demand spike — shops load up 60%.")
        if self.ev["active"]:
            self._alert("ev", "E-boda charging session in progress.")

        ts = time.time()
        self.decision_log.append({
            "ts": ts, "tick": self.tick_count, "hour": round(hour, 3),
            "headline": alloc["headline"], "reason": alloc["reason"],
        })
        snapshot = {
            "ts": ts,
            "tick": self.tick_count,
            "sim_hour": round(hour, 3),
            "solar_w": round(solar, 2),
            "soc": round(self.soc, 2),
            "cloud": cloud,
            "spike": spike,
            "peak_soon": peak_soon,
            "requested": {k: round(v, 2) for k, v in req.items()},
            "allocation": alloc,
            "ev": dict(self.ev),
            "mode": "simulation",
        }
        self.history.append(snapshot)
        self.current = snapshot
        self.sim_minutes += SIM_MINUTES_PER_TICK

        try:
            store.insert_reading(ts, hour, solar, self.soc, alloc["clinic"],
                                 alloc["homes"], alloc["shops"], alloc["ev"],
                                 alloc["battery_charge"], alloc["discharge_w"])
            store.insert_allocation(ts, alloc["clinic"], alloc["homes"],
                                    alloc["shops"], alloc["ev"],
                                    alloc["battery_charge"], alloc["discharge_w"],
                                    alloc["headline"], alloc["reason"])
        except Exception:
            pass
        return snapshot


state = SimState()


async def tick_loop() -> None:
    """Run forever, ticking the shared state every TICK_SECONDS."""
    while True:
        await asyncio.sleep(TICK_SECONDS)
        try:
            state.tick()
        except Exception:
            pass
