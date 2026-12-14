"""API tests over fastapi.testclient (no network: AI is monkeypatched)."""

import json
import os

import pytest

LIVE_AI = os.getenv("SOLARIS_LIVE_AI") == "1"


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["mode"] == "simulation"


def test_energy_current(client):
    r = client.get("/energy/current")
    assert r.status_code == 200
    body = r.json()
    for key in ("solar_w", "soc", "requested", "allocation", "mode"):
        assert key in body, key
    assert body["mode"] == "simulation"


def test_post_energy_runs_optimizer(client):
    r = client.post("/energy", json={
        "solar_w": 500, "soc": 60, "clinic_req": 100, "homes_req": 100,
        "shops_req": 250, "ev_req": 150, "peak_soon": False,
    })
    assert r.status_code == 200
    alloc = r.json()["allocation"]
    # S=500+400=900 surplus: all loads served, but served (600 W) exceeds
    # solar (500 W) so the surplus-charge is clamped to 0 and the battery
    # discharges the shortfall.
    assert (alloc["clinic"], alloc["homes"], alloc["shops"], alloc["ev"],
            alloc["battery_charge"], alloc["discharge_w"]) == (100, 100, 250, 150, 0, 100)


def test_energy_history(client):
    r = client.get("/energy/history", params={"minutes": 1})
    assert r.status_code == 200
    body = r.json()
    assert body["count"] >= 1
    assert "allocation" in body["points"][-1]


def test_forecast(client):
    r = client.get("/forecast")
    assert r.status_code == 200
    body = r.json()
    assert body["model"] in ("linear", "randomforest")
    for key in ("mae_w", "mape_pct", "baseline_mae_w", "baseline_mape_pct"):
        assert key in body["metrics"], key
    assert len(body["points"]) == 4
    assert body["mode"] == "simulation"


def test_allocation(client):
    r = client.get("/allocation")
    assert r.status_code == 200
    body = r.json()
    assert set(body["allocation"]) >= {"clinic", "homes", "shops", "ev",
                                       "battery_charge", "headline", "reason"}


def test_charging_start_stop(client):
    r = client.post("/charging", json={"action": "start", "session_wh": 300})
    assert r.status_code == 200
    assert r.json()["ev"]["active"] is True
    r = client.post("/charging", json={"action": "stop"})
    assert r.status_code == 200
    assert r.json()["ev"]["active"] is False


def test_alerts(client):
    r = client.get("/alerts")
    assert r.status_code == 200
    assert "alerts" in r.json()


@pytest.mark.parametrize("name", ["cloud", "spike", "ev", "lowbattery"])
def test_scenarios(client, name):
    r = client.post(f"/scenario/{name}")
    assert r.status_code == 200
    body = r.json()
    assert body["scenario"] == name
    assert body["status"] == "triggered"


def test_scenario_invalid(client):
    r = client.post("/scenario/flood")
    assert r.status_code in (404, 422)


def test_lowbattery_sheds_loads(client):
    from app.sim import state as sim_state

    client.post("/scenario/lowbattery")
    snap = sim_state.tick()
    assert snap["soc"] <= 20
    assert snap["allocation"]["shops"] == 0
    assert snap["allocation"]["ev"] == 0


def test_sse_first_event(client):
    with client.stream("GET", "/stream/live") as r:
        assert r.status_code == 200
        for line in r.iter_lines():
            if line.startswith("data:"):
                payload = json.loads(line[len("data:"):])
                assert payload["mode"] == "simulation"
                assert "allocation" in payload
                break
        else:
            raise AssertionError("no SSE data event received")


def test_ai_explain_monkeypatched(client, monkeypatch):
    import app.ai as ai

    def fake_explain(state):
        return {"headline": "Test headline", "reason": "Test reason",
                "action": "Test action", "impact": "Test impact",
                "language": state.get("language", "en")}

    monkeypatch.setattr(ai, "explain", fake_explain)
    r = client.post("/ai/explain", json={"language": "sw"})
    assert r.status_code == 200
    body = r.json()
    assert body["headline"] == "Test headline"
    assert body["language"] == "sw"


def test_ai_chat_monkeypatched(client, monkeypatch):
    import app.ai as ai

    monkeypatch.setattr(ai, "chat_with_model",
                        lambda messages, context=None: ("simulated reply", "test/model"))
    r = client.post("/ai/chat", json={
        "messages": [{"role": "user", "content": "Why did the EV stop?"}]})
    assert r.status_code == 200
    assert r.json()["reply"] == "simulated reply"


def test_ai_explain_fallback_on_failure(client, monkeypatch):
    import app.ai as ai

    monkeypatch.setattr(ai, "explain", ai._fallback)
    r = client.post("/ai/explain", json={"language": "en"})
    assert r.status_code == 200
    assert "headline" in r.json()


@pytest.mark.live
@pytest.mark.skipif(not LIVE_AI, reason="live NVIDIA test skipped by default")
def test_ai_explain_live(client):
    r = client.post("/ai/explain", json={"language": "en"})
    assert r.status_code == 200
    body = r.json()
    for key in ("headline", "reason", "action", "impact", "language"):
        assert body[key], key
    # Fallback chain: a live answer must name the model that produced it.
    assert body.get("fallback") is False, body
    assert body.get("model"), body


@pytest.mark.live
@pytest.mark.skipif(not LIVE_AI, reason="live NVIDIA test skipped by default")
def test_ai_fallback_chain_live(client, monkeypatch):
    """With a bogus primary, the chain must still answer via a fallback model."""
    import app.ai as ai

    ai._last_good_model = None
    monkeypatch.setenv("NVIDIA_MODEL_ID", "nvidia/does-not-exist-xyz")
    monkeypatch.delenv("NVIDIA_FALLBACK_MODEL_IDS", raising=False)
    try:
        r = client.post("/ai/explain", json={"language": "en"})
    finally:
        ai._last_good_model = None
    assert r.status_code == 200
    body = r.json()
    assert body.get("fallback") is False, body
    assert body.get("model") not in (None, "", "nvidia/does-not-exist-xyz"), body
    assert "think>" not in (body.get("reason") or ""), body
