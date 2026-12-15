"""Solaris Grid AI simulation backend (FastAPI)."""

from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from typing import Any, Literal

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import ai as ai_mod
from . import optimizer as opt
from . import payments
from . import sim as sim_mod
from . import store
from .forecast import get_forecast
from .sim import TICK_SECONDS, VALID_SCENARIOS, state


@asynccontextmanager
async def lifespan(app: FastAPI):
    store.init_db()
    if not state.current:
        state.tick()
    task = asyncio.create_task(sim_mod.tick_loop())
    yield
    task.cancel()


app = FastAPI(
    title="Solaris Grid AI",
    summary="Simulation backend: optimizer, forecast and NVIDIA AI",
    description=(
        "FastAPI backend for the Solaris Grid AI demo. Serves the priority "
        "optimizer, a 2-second simulation loop, demand/solar forecasts and "
        "NVIDIA AI explanations. All numbers are simulation outputs."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(payments.router)


# -- models ---------------------------------------------------------------
class EnergyIn(BaseModel):
    solar_w: float | None = Field(default=None, description="Solar output in watts")
    soc: float | None = Field(default=None, description="Battery state of charge (%)")
    clinic_req: float | None = None
    homes_req: float | None = None
    shops_req: float | None = None
    ev_req: float | None = None
    peak_soon: bool | None = None


class ChargingIn(BaseModel):
    action: Literal["start", "stop"] = "start"
    session_wh: float = 300.0


class ExplainIn(BaseModel):
    language: str = Field(default="en", description="en, sw or luo")
    state: dict[str, Any] | None = None


class ChatMessage(BaseModel):
    role: str = "user"
    content: str


class ChatIn(BaseModel):
    messages: list[ChatMessage]
    context: dict[str, Any] | None = None


# -- core -----------------------------------------------------------------
@app.get("/", tags=["System"], summary="Service info")
def root() -> dict[str, str]:
    return {"service": "solaris-backend", "mode": "simulation",
            "health": "/health", "docs": "/docs"}


@app.get("/health", tags=["System"], summary="Health check")
def health() -> dict[str, Any]:
    cur = state.current or state.tick()
    return {"status": "ok", "service": "solaris-backend", "mode": "simulation",
            "tick": cur.get("tick"), "soc": cur.get("soc")}


@app.post("/energy", tags=["Energy"], summary="Submit energy reading (ESP32)")
def post_energy(body: EnergyIn) -> dict[str, Any]:
    cur = state.current or state.tick()
    req_cur = cur.get("requested", {}) or {}
    solar = body.solar_w if body.solar_w is not None else float(cur.get("solar_w", 0.0))
    soc = body.soc if body.soc is not None else float(cur.get("soc", 60.0))
    req = {
        "clinic": body.clinic_req if body.clinic_req is not None else float(req_cur.get("clinic", 100.0)),
        "homes": body.homes_req if body.homes_req is not None else float(req_cur.get("homes", 40.0)),
        "shops": body.shops_req if body.shops_req is not None else float(req_cur.get("shops", 250.0)),
        "ev": body.ev_req if body.ev_req is not None else float(req_cur.get("ev", 0.0)),
    }
    peak = body.peak_soon if body.peak_soon is not None else bool(cur.get("peak_soon", False))
    alloc = opt.allocate(solar, soc, req, peak)
    try:
        import time as _t

        store.insert_allocation(_t.time(), alloc["clinic"], alloc["homes"],
                                alloc["shops"], alloc["ev"],
                                alloc["battery_charge"], alloc["discharge_w"],
                                alloc["headline"], alloc["reason"])
    except Exception:
        pass
    return {"inputs": {"solar_w": solar, "soc": soc, "requested": req,
                       "peak_soon": peak},
            "allocation": alloc, "mode": "simulation"}


@app.get("/energy/current", tags=["Energy"], summary="Current energy state")
def energy_current() -> dict[str, Any]:
    return state.current or state.tick()


@app.get("/energy/history", tags=["Energy"], summary="Recent energy history")
def energy_history(
    minutes: int = Query(default=60, ge=1, le=1440, description="Lookback window"),
) -> dict[str, Any]:
    per_minute = int(60 / TICK_SECONDS)
    points = list(state.history)[-minutes * per_minute:]
    return {"minutes": minutes, "count": len(points), "points": points,
            "mode": "simulation"}


@app.get("/forecast", tags=["Energy"], summary="Demand and solar forecast")
def forecast(horizon_min: int = Query(default=60, ge=15, le=240)) -> dict[str, Any]:
    steps = max(15, (horizon_min // 15) * 15)
    hour = (state.current or {}).get("sim_hour")
    return get_forecast(horizon_min=steps, start_hour=hour)


@app.get("/allocation", tags=["Energy"], summary="Current power allocation")
def allocation() -> dict[str, Any]:
    cur = state.current or state.tick()
    return {"tick": cur.get("tick"), "sim_hour": cur.get("sim_hour"),
            "solar_w": cur.get("solar_w"), "soc": cur.get("soc"),
            "requested": cur.get("requested"),
            "allocation": cur.get("allocation"), "mode": "simulation"}


@app.post("/charging", tags=["EV"], summary="Control EV charging")
def charging(body: ChargingIn) -> dict[str, Any]:
    if body.action == "stop":
        ev = state.stop_ev("stopped")
    else:
        ev = state.start_ev(body.session_wh)
    return {"ev": ev, "mode": "simulation"}


@app.get("/alerts", tags=["System"], summary="Active and recent alerts")
def alerts(limit: int = Query(default=50, ge=1, le=200)) -> dict[str, Any]:
    items = list(state.alerts)[-limit:]
    return {"count": len(items), "alerts": items, "mode": "simulation"}


@app.post("/scenario/{name}", tags=["Scenarios"], summary="Trigger demo scenario")
def scenario(name: Literal["cloud", "spike", "ev", "lowbattery"]) -> dict[str, Any]:
    assert name in VALID_SCENARIOS
    result = state.trigger(name)
    result["mode"] = "simulation"
    return result


@app.get("/stream/live", tags=["Stream"], summary="Live state stream (SSE)")
async def stream_live():
    async def gen():
        while True:
            snap = state.current or state.tick()
            yield f"data: {json.dumps(snap, default=str)}\n\n"
            await asyncio.sleep(TICK_SECONDS)

    return StreamingResponse(gen(), media_type="text/event-stream")


# -- AI -------------------------------------------------------------------
@app.post("/ai/explain", tags=["AI"], summary="AI decision explainer")
def ai_explain(body: ExplainIn) -> dict[str, Any]:
    cur = state.current or state.tick()
    full_state: dict[str, Any] = {**cur, "language": body.language}
    if body.state:
        full_state.update(body.state)
        full_state.setdefault("language", body.language)
    full_state["decisions"] = list(state.decision_log)[-5:]
    return ai_mod.explain(full_state)


@app.post("/ai/chat", tags=["AI"], summary="Ask Solaris operator chat")
def ai_chat(body: ChatIn) -> dict[str, Any]:
    cur = state.current or state.tick()
    context = body.context or {
        "current": cur,
        "decisions": list(state.decision_log)[-10:],
    }
    messages = [m.model_dump() for m in body.messages]
    reply, model = ai_mod.chat_with_model(messages, context)
    out: dict[str, Any] = {"reply": reply, "mode": "simulation",
                           "fallback": model is None}
    if model is not None:
        out["model"] = model
    return out
