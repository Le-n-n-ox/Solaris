"""NVIDIA AI integration via an OpenAI-compatible client.

Reads NVIDIA_BASE_URL / NVIDIA_MODEL_ID / NVIDIA_API_KEY from the repository
root .env with python-dotenv. API keys are never printed, logged or returned.
Every AI call has a rule-based fallback: on ANY failure (network, invalid
response, content=None, schema mismatch) the caller gets template text, never
an error.

Model selection is a fallback chain: NVIDIA_MODEL_ID first, then the optional
comma-separated NVIDIA_FALLBACK_MODEL_IDS env var (or a built-in default
list), trying each model in turn. The last model that succeeded is remembered
in-memory and tried first on the next call.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from pydantic import BaseModel, ValidationError

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(ROOT_ENV)

LANGS = ("en", "sw", "luo")

# Default fallback chain (verified working 2026-12-14; fastest first).
DEFAULT_FALLBACK_MODEL_IDS: tuple[str, ...] = (
    "nvidia/nemotron-3.5-super-vl-120b-a12b",
    "nvidia/nemotron-3-ultra-550b-a55b",
    "nvidia/nemotron-3.5-lightning-30b-a3b",
)

COMPLETION_TIMEOUT_S = 20.0
EXPLAIN_MAX_TOKENS = 1500
CHAT_MAX_TOKENS = 1500

_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)

# Last model id that returned usable content; tried first next time.
_last_good_model: str | None = None


class Explanation(BaseModel):
    headline: str
    reason: str
    action: str
    impact: str
    language: str = "en"


def _client():  # lazy so importing this module never needs a key
    from openai import OpenAI

    return OpenAI(
        base_url=os.environ.get("NVIDIA_BASE_URL"),
        api_key=os.environ.get("NVIDIA_API_KEY"),
        timeout=COMPLETION_TIMEOUT_S,
    )


def _model_chain() -> list[str]:
    """Ordered candidate model ids: primary, then env list or defaults."""
    chain: list[str] = []
    primary = (os.environ.get("NVIDIA_MODEL_ID") or "").strip()
    if primary:
        chain.append(primary)
    raw = (os.environ.get("NVIDIA_FALLBACK_MODEL_IDS") or "").strip()
    fallbacks = [m.strip() for m in raw.split(",") if m.strip()] if raw else list(DEFAULT_FALLBACK_MODEL_IDS)
    chain.extend(fallbacks)
    # Dedupe, preserving order.
    seen: set[str] = set()
    out: list[str] = []
    for m in chain:
        if m not in seen:
            seen.add(m)
            out.append(m)
    # Prefer the last model that worked.
    global _last_good_model
    if _last_good_model in out:
        out.remove(_last_good_model)
        out.insert(0, _last_good_model)
    return out


def strip_think(text: str) -> str:
    """Remove <think>...</think> reasoning blocks from completion content."""
    return _THINK_RE.sub("", text).strip()


def short_model_name(model_id: str) -> str:
    """Human-friendly label, e.g. 'nvidia/nemotron-3.5-super-vl-120b-a12b' -> 'nemotron-3.5-super'."""
    name = model_id.split("/")[-1]
    parts = name.split("-")
    return "-".join(parts[:3]) if len(parts) > 3 else name


def _complete(
    messages: list[dict[str, str]],
    *,
    temperature: float,
    max_tokens: int,
    json_object: bool = False,
) -> tuple[str, str]:
    """Run the fallback chain; return (cleaned content, winning model id).

    Raises RuntimeError when every model fails.
    """
    global _last_good_model
    chain = _model_chain()
    if not chain:
        raise RuntimeError("no NVIDIA models configured")
    client = _client()
    kwargs: dict[str, Any] = {
        "temperature": temperature,
        "max_tokens": max_tokens,
        "messages": messages,
        # Live-tested 2026-12-14: ~3-5x faster on nemotron-3.5, valid JSON kept.
        "extra_body": {"chat_template_kwargs": {"enable_thinking": False}},
    }
    if json_object:
        kwargs["response_format"] = {"type": "json_object"}
    for model in chain:
        try:
            resp = client.chat.completions.create(model=model, **kwargs)
            content = resp.choices[0].message.content
            if not content or not str(content).strip():
                continue  # empty/None content counts as failure
            cleaned = strip_think(str(content))
            if not cleaned:
                continue
            _last_good_model = model
            return cleaned, model
        except Exception:
            continue
    raise RuntimeError("all NVIDIA models failed")


def _lang(state: dict[str, Any]) -> str:
    lang = state.get("language", "en")
    return lang if lang in LANGS else "en"


def _fallback(state: dict[str, Any]) -> dict[str, Any]:
    alloc = state.get("allocation", {}) or {}
    ev = state.get("ev", {}) or {}
    headline = str(alloc.get("headline", "Solaris simulation running"))
    reason = str(alloc.get(
        "reason",
        "The optimizer allocated available solar and battery power by priority: "
        "clinic first, then homes, shops and EV charging.",
    ))
    ev_state = str(ev.get("state", "idle"))
    if ev_state in ("throttled", "delayed"):
        action = "EV charging is limited right now; it resumes automatically when supply recovers."
    elif ev_state == "charging":
        action = "EV charging continues; no operator action needed."
    else:
        action = "No operator action needed; the system rebalances every 2 seconds."
    served = sum(float(alloc.get(z, 0.0) or 0.0) for z in ("clinic", "homes", "shops", "ev"))
    impact = (f"Critical loads stay served; {served:.0f} W currently allocated. "
              "Figures are simulation outputs, not field measurements.")
    return {"headline": headline, "reason": reason, "action": action,
            "impact": impact, "language": _lang(state), "fallback": True}


def explain(state: dict[str, Any]) -> dict[str, Any]:
    """Explain the current allocation decision as structured JSON."""
    if not isinstance(state, dict):
        state = {}
    try:
        lang = _lang(state)
        alloc = state.get("allocation", {})
        compact = json.dumps({
            "language": lang,
            "sim_hour": state.get("sim_hour"),
            "solar_w": state.get("solar_w"),
            "soc": state.get("soc"),
            "requested": state.get("requested"),
            "allocation": alloc,
            "ev": state.get("ev"),
            "peak_soon": state.get("peak_soon"),
        }, default=str)[:2000]
        content, model = _complete(
            [
                {"role": "system", "content": (
                    "You explain Solaris Grid AI simulation decisions for a village "
                    "mini-grid demo. Reply with JSON only: "
                    '{"headline": "...", "reason": "...", "action": "...", '
                    '"impact": "...", "language": "en|sw|luo"}. '
                    "Use the requested language. All numbers are SIMULATION outputs; "
                    "never present them as measured field results. Keep each field "
                    "to one or two short sentences.")},
                {"role": "user", "content": (
                    f"Explain this simulated grid state in language '{lang}': {compact}")},
            ],
            temperature=0.2,
            max_tokens=EXPLAIN_MAX_TOKENS,
            json_object=True,
        )
        data = json.loads(content)
        data["language"] = lang
        out = Explanation(**data).model_dump()
        out["fallback"] = False
        out["model"] = model
        return out
    except (ValidationError, ValueError, KeyError, TypeError, AttributeError,
            RuntimeError, Exception):
        return _fallback(state)


def chat_with_model(
    messages: list[dict[str, str]],
    context: dict[str, Any] | None = None,
) -> tuple[str, str | None]:
    """Grounded operator chat; returns (reply, model id or None on fallback)."""
    try:
        summary = json.dumps(context or {}, default=str)[:2500]
        convo = [{"role": m.get("role", "user"), "content": m.get("content", "")}
                 for m in messages[-12:]]
        content, model = _complete(
            [
                {"role": "system", "content": (
                    "You are the 'Ask Solaris' operator assistant for a simulated "
                    "solar mini-grid demo (clinic, homes, shops, e-boda EV charging, "
                    "battery). Answer ONLY from the live simulation state below and "
                    "the conversation; never invent measured field results. Always "
                    "make clear this is a SIMULATION. Key facts: clinic load is "
                    "critical and never shed above 5% SOC; priorities are clinic > "
                    "homes > shops > EV; the battery floor is 20% SOC and ceiling "
                    "95%; EV sessions are 300 Wh. Be concise (under 120 words).\n"
                    f"Live simulation state: {summary}")},
                *convo,
            ],
            temperature=0.4,
            max_tokens=CHAT_MAX_TOKENS,
        )
        return content, model
    except Exception:
        headline = ""
        if isinstance(context, dict):
            cur = context.get("current", {}) or {}
            headline = str((cur.get("allocation", {}) or {}).get("headline", ""))
        tail = f" Current status: {headline}." if headline else ""
        return ("Solaris is running as a simulation demo and the AI service is "
                f"unreachable, so here is the rule-based status instead.{tail} "
                "All figures shown are simulation outputs, not field measurements."), None


def chat(messages: list[dict[str, str]], context: dict[str, Any] | None = None) -> str:
    """Grounded operator chat over the live simulation state."""
    reply, _ = chat_with_model(messages, context)
    return reply
