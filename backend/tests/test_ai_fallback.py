"""Unit tests for the NVIDIA model fallback chain (mocked HTTP, no network)."""

import json

import pytest

import app.ai as ai


class _Msg:
    def __init__(self, content):
        self.content = content


class _Choice:
    def __init__(self, content):
        self.message = _Msg(content)


class _Resp:
    def __init__(self, content):
        self.choices = [_Choice(content)]


class FakeCompletions:
    """content_by_model maps model id -> content string, None, or Exception."""

    def __init__(self, content_by_model):
        self.content_by_model = content_by_model
        self.calls: list[str] = []

    def create(self, *, model, **kwargs):
        self.calls.append(model)
        outcome = self.content_by_model.get(model, RuntimeError(f"HTTP 400 for {model}"))
        if isinstance(outcome, Exception):
            raise outcome
        return _Resp(outcome)


class FakeClient:
    def __init__(self, content_by_model):
        self.chat = type("Chat", (), {})()
        self.chat.completions = FakeCompletions(content_by_model)


GOOD_JSON = json.dumps({
    "headline": "EV capped for the evening peak",
    "reason": "Battery at 55% with peak forecast soon.",
    "action": "Cap EV charging until solar recovers.",
    "impact": "Clinic stays fully served.",
})

STATE = {
    "sim_hour": 17.5, "solar_w": 104.0, "soc": 55.0, "language": "en",
    "requested": {"clinic": 100, "homes": 100, "shops": 30, "ev": 150},
    "allocation": {"clinic": 100, "homes": 100, "shops": 30, "ev": 45},
    "ev": {"active": True, "state": "throttled"},
}


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    monkeypatch.setenv("NVIDIA_MODEL_ID", "nvidia/primary-model")
    monkeypatch.delenv("NVIDIA_FALLBACK_MODEL_IDS", raising=False)
    ai._last_good_model = None
    yield
    ai._last_good_model = None


def _patch_client(monkeypatch, content_by_model):
    fake = FakeClient(content_by_model)
    monkeypatch.setattr(ai, "_client", lambda: fake)
    return fake


def test_primary_tried_first(monkeypatch):
    fake = _patch_client(monkeypatch, {"nvidia/primary-model": GOOD_JSON})
    out = ai.explain(dict(STATE))
    assert out["fallback"] is False
    assert out["model"] == "nvidia/primary-model"
    assert fake.chat.completions.calls == ["nvidia/primary-model"]


def test_falls_through_to_first_working_default(monkeypatch):
    first_default = ai.DEFAULT_FALLBACK_MODEL_IDS[0]
    fake = _patch_client(monkeypatch, {
        "nvidia/primary-model": RuntimeError("HTTP 400"),
        first_default: GOOD_JSON,
    })
    out = ai.explain(dict(STATE))
    assert out["fallback"] is False
    assert out["model"] == first_default
    assert fake.chat.completions.calls == ["nvidia/primary-model", first_default]


def test_empty_content_counts_as_failure(monkeypatch):
    second = ai.DEFAULT_FALLBACK_MODEL_IDS[1]
    fake = _patch_client(monkeypatch, {
        "nvidia/primary-model": RuntimeError("HTTP 400"),
        ai.DEFAULT_FALLBACK_MODEL_IDS[0]: None,  # content=None
        second: GOOD_JSON,
    })
    out = ai.explain(dict(STATE))
    assert out["fallback"] is False
    assert out["model"] == second
    assert fake.chat.completions.calls == [
        "nvidia/primary-model", ai.DEFAULT_FALLBACK_MODEL_IDS[0], second]


def test_think_blocks_stripped(monkeypatch):
    payload = "<think>internal reasoning here</think>" + GOOD_JSON
    _patch_client(monkeypatch, {"nvidia/primary-model": payload})
    out = ai.explain(dict(STATE))
    assert out["fallback"] is False
    assert "internal reasoning" not in json.dumps(out)


def test_sticky_last_good_model(monkeypatch):
    winner = ai.DEFAULT_FALLBACK_MODEL_IDS[2]
    fake = _patch_client(monkeypatch, {
        "nvidia/primary-model": GOOD_JSON,
        winner: GOOD_JSON,
    })
    ai._last_good_model = winner
    out = ai.explain(dict(STATE))
    assert out["model"] == winner
    # Winner retried first; primary never called.
    assert fake.chat.completions.calls == [winner]


def test_env_fallback_list_honored(monkeypatch):
    monkeypatch.setenv("NVIDIA_FALLBACK_MODEL_IDS", "custom/a,custom/b")
    fake = _patch_client(monkeypatch, {
        "nvidia/primary-model": RuntimeError("HTTP 400"),
        "custom/a": RuntimeError("HTTP 404"),
        "custom/b": GOOD_JSON,
    })
    out = ai.explain(dict(STATE))
    assert out["fallback"] is False
    assert out["model"] == "custom/b"
    assert fake.chat.completions.calls == ["nvidia/primary-model", "custom/a", "custom/b"]


def test_total_failure_returns_rule_based_fallback(monkeypatch):
    _patch_client(monkeypatch, {})
    out = ai.explain(dict(STATE))
    assert out["fallback"] is True
    assert "model" not in out
    assert out["headline"]  # template text still present


def test_chat_returns_model_on_success(monkeypatch):
    _patch_client(monkeypatch, {"nvidia/primary-model": "Solar is low; clinic first (simulation)."})
    reply, model = ai.chat_with_model([{"role": "user", "content": "hi"}], {})
    assert model == "nvidia/primary-model"
    assert "clinic" in reply


def test_chat_falls_back_with_none_model(monkeypatch):
    _patch_client(monkeypatch, {})
    reply, model = ai.chat_with_model([{"role": "user", "content": "hi"}], {})
    assert model is None
    assert "rule-based" in reply


@pytest.mark.parametrize(("model_id", "short"), [
    ("nvidia/nemotron-3.5-super-vl-120b-a12b", "nemotron-3.5-super"),
    ("nvidia/nemotron-3-ultra-550b-a55b", "nemotron-3-ultra"),
    ("nvidia/nemotron-3.5-lightning-30b-a3b", "nemotron-3.5-lightning"),
    ("plain-model", "plain-model"),
])
def test_short_model_name(model_id, short):
    assert ai.short_model_name(model_id) == short
