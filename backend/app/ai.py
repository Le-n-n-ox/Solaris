"""NVIDIA AI integration via an OpenAI-compatible client.

Reads NVIDIA_BASE_URL / NVIDIA_MODEL_ID / NVIDIA_API_KEY from the repository
root .env with python-dotenv. API keys are never printed, logged or returned.
Every AI call has a rule-based fallback: on ANY failure (network, invalid
response, content=None, schema mismatch) the caller gets template text, never
an error.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from pydantic import BaseModel, ValidationError

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(ROOT_ENV)

LANGS = ("en", "sw", "luo")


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
        timeout=15.0,
    )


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
        model = os.environ.get("NVIDIA_MODEL_ID")
        if not model:
            raise RuntimeError("NVIDIA_MODEL_ID not configured")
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
        resp = _client().chat.completions.create(
            model=model,
            temperature=0.2,
            max_tokens=400,
            response_format={"type": "json_object"},
            messages=[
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
        )
        content = resp.choices[0].message.content
        if not content:
            raise ValueError("empty completion content")
        data = json.loads(content)
        data["language"] = lang
        out = Explanation(**data).model_dump()
        out["fallback"] = False
        return out
    except (ValidationError, ValueError, KeyError, TypeError, AttributeError,
            RuntimeError, Exception):
        return _fallback(state)


def chat(messages: list[dict[str, str]], context: dict[str, Any] | None = None) -> str:
    """Grounded operator chat over the live simulation state."""
    try:
        model = os.environ.get("NVIDIA_MODEL_ID")
        if not model:
            raise RuntimeError("NVIDIA_MODEL_ID not configured")
        summary = json.dumps(context or {}, default=str)[:2500]
        convo = [{"role": m.get("role", "user"), "content": m.get("content", "")}
                 for m in messages[-12:]]
        resp = _client().chat.completions.create(
            model=model,
            temperature=0.4,
            max_tokens=500,
            messages=[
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
        )
        content = resp.choices[0].message.content
        if not content:
            raise ValueError("empty completion content")
        return content
    except Exception:
        headline = ""
        if isinstance(context, dict):
            cur = context.get("current", {}) or {}
            headline = str((cur.get("allocation", {}) or {}).get("headline", ""))
        tail = f" Current status: {headline}." if headline else ""
        return ("Solaris is running as a simulation demo and the AI service is "
                f"unreachable, so here is the rule-based status instead.{tail} "
                "All figures shown are simulation outputs, not field measurements.")
