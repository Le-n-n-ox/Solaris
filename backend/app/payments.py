"""Paystack payments for e-boda charging (TEST MODE ONLY).

Flow (doc section 6.2, EV-charging fees):
  1. Rider picks a package; the server computes the price (never the browser).
  2. POST /payments/initialize -> Paystack /transaction/initialize, returns an
     access_code for the inline popup and an authorization_url for redirect.
  3. Payment is confirmed by GET /payments/verify/{reference} (called by the
     popup success handler or the /payment/callback page) and/or by the signed
     POST /payments/webhook from Paystack.
  4. Both paths call fulfil(), which is idempotent: a payment can start or
     extend exactly one simulated EV charging session.

Keys are read from the repository root .env on every call (so a restart is
not needed after adding them). The secret key is never logged or returned;
only the public key ever reaches the browser. Live keys (sk_live_) are
detected and refused: this demo never moves real money.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import logging
import os
import time
import uuid
from pathlib import Path
from typing import Any

import httpx
from dotenv import dotenv_values
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from . import daraja, store
from .sim import state

log = logging.getLogger("solaris.payments")

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
PAYSTACK_API = "https://api.paystack.co"
CURRENCY = "KES"
LOCAL_FRONTEND = "http://localhost:3000"
CALLBACK_PATH = "/payment/callback"
NGROK_API = "http://127.0.0.1:4040/api/tunnels"

# Illustrative tariff (time-of-use idea, doc reference [4]). Not real prices.
SOLAR_HOURS = (10.0, 15.0)  # simulated hours with the cheaper solar price
PRICE_SOLAR_KES_PER_KWH = 25.0
PRICE_STANDARD_KES_PER_KWH = 40.0
# The demonstrator is a scaled low-voltage model: 1 kWh sold = 100 Wh simulated.
SIM_WH_PER_KWH = 100.0

PACKAGES: dict[str, dict[str, Any]] = {
    "topup": {"label": "Top-up", "kwh": 1.0, "blurb": "Quick top-up between trips"},
    "full": {"label": "Full charge", "kwh": 3.0, "blurb": "A full e-boda battery"},
}

router = APIRouter(prefix="/payments", tags=["Payments"])


# -- keys -------------------------------------------------------------------
def _env() -> dict[str, str]:
    """Merge the .env file (fresh read) with the process environment."""
    merged: dict[str, str] = {}
    try:
        merged.update({k: v for k, v in dotenv_values(ROOT_ENV).items() if v})
    except Exception:
        pass
    merged.update({k: v for k, v in os.environ.items() if "PAYSTACK" in k or k == "PUBLIC_BASE_URL"})
    return merged


def _find_key(env: dict[str, str], kind: str) -> str | None:
    preferred = f"PAYSTACK_{kind}_KEY"
    if env.get(preferred):
        return env[preferred].strip()
    for name, value in env.items():
        upper = name.upper()
        if "PAYSTACK" in upper and kind in upper and value:
            return value.strip()
    return None


def secret_key() -> str | None:
    return _find_key(_env(), "SECRET")


def public_key() -> str | None:
    return _find_key(_env(), "PUBLIC")


def key_mode() -> str:
    """'test', 'live' or 'missing' (never exposes the key itself)."""
    sk = secret_key()
    if not sk:
        return "missing"
    if sk.startswith("sk_test_"):
        return "test"
    if sk.startswith("sk_live_"):
        return "live"
    return "unknown"


# -- public URL (ngrok) -------------------------------------------------------
def public_base_url() -> str | None:
    """PUBLIC_BASE_URL from .env, else a running ngrok tunnel to port 3000."""
    env_url = _env().get("PUBLIC_BASE_URL")
    if env_url:
        return env_url.rstrip("/")
    try:
        r = httpx.get(NGROK_API, timeout=0.6)
        for t in r.json().get("tunnels", []):
            url = str(t.get("public_url", ""))
            addr = str((t.get("config") or {}).get("addr", ""))
            if url.startswith("https://") and addr.endswith("3000"):
                return url.rstrip("/")
    except Exception:
        return None
    return None


def callback_url() -> str:
    return f"{public_base_url() or LOCAL_FRONTEND}{CALLBACK_PATH}"


# -- pricing (server-side only) ------------------------------------------------
def current_pricing() -> dict[str, Any]:
    cur = state.current or state.tick()
    hour = float(cur.get("sim_hour", 12.0))
    solar_w = float(cur.get("solar_w", 0.0))
    alloc = cur.get("allocation") or {}
    community = sum(float(alloc.get(z, 0.0)) for z in ("clinic", "homes", "shops"))
    solar_window = SOLAR_HOURS[0] <= hour < SOLAR_HOURS[1]
    per_kwh = PRICE_SOLAR_KES_PER_KWH if solar_window else PRICE_STANDARD_KES_PER_KWH
    if solar_window and solar_w > community:
        rec = ("solar", "Charge now from solar surplus: cheapest time of day.")
    elif bool(cur.get("peak_soon")):
        rec = ("peak", "Evening peak: Solaris may throttle or delay this charge to protect homes and the clinic.")
    else:
        rec = ("standard", "Standard price. Solaris will fit the charge around community demand.")
    return {
        "sim_hour": round(hour, 2),
        "tariff": "solar" if solar_window else "standard",
        "price_per_kwh_kes": per_kwh,
        "recommendation": {"kind": rec[0], "text": rec[1]},
        "packages": [
            {"id": pid, **p, "amount_kes": round(p["kwh"] * per_kwh, 2)}
            for pid, p in PACKAGES.items()
        ],
    }


def _price(package_id: str) -> tuple[dict[str, Any], float]:
    if package_id not in PACKAGES:
        raise HTTPException(status_code=400, detail="Unknown package")
    per_kwh = current_pricing()["price_per_kwh_kes"]
    pkg = PACKAGES[package_id]
    return pkg, round(pkg["kwh"] * per_kwh, 2)


# -- Paystack HTTP ------------------------------------------------------------
class PaystackUnreachable(Exception):
    """Network failure talking to Paystack (venue internet down, etc.)."""


class PaystackError(Exception):
    """Paystack answered with an error. `data` keeps Paystack's `data` object (e.g. gateway_response)."""

    def __init__(self, message: str, data: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.data = data or {}


def paystack_request(method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    sk = secret_key()
    if not sk:
        raise PaystackError("Paystack secret key not configured")
    try:
        r = httpx.request(
            method,
            f"{PAYSTACK_API}{path}",
            json=payload,
            headers={"Authorization": f"Bearer {sk}", "Content-Type": "application/json"},
            timeout=12.0,
        )
    except httpx.HTTPError as exc:
        raise PaystackUnreachable(type(exc).__name__) from None
    try:
        body = r.json()
    except ValueError:
        raise PaystackError(f"Paystack returned HTTP {r.status_code}") from None
    if r.status_code >= 400 or not body.get("status"):
        data = body.get("data") if isinstance(body.get("data"), dict) else None
        raise PaystackError(str(body.get("message") or f"HTTP {r.status_code}"), data)
    return body


# -- fulfilment ---------------------------------------------------------------
def _public(p: dict[str, Any] | None) -> dict[str, Any] | None:
    if p is None:
        return None
    keep = ("reference", "ts_created", "ts_paid", "package_id", "kwh", "sim_wh",
            "amount_kes", "currency", "status", "mode", "channel", "fulfilled_by",
            "ev_session_id", "provider", "note")
    out = {k: p.get(k) for k in keep}
    out["package_label"] = PACKAGES.get(str(p.get("package_id")), {}).get("label", p.get("package_id"))
    return out


def _start_charge(reference: str, sim_wh: float) -> None:
    """Start a simulated EV session, or extend the one already running."""
    if state.ev.get("active"):
        state.ev["session_wh"] = float(state.ev["session_wh"]) + sim_wh
    else:
        state.start_ev(sim_wh)
    store.set_payment_session(reference, state.ev_session_id)
    state._alert("payment", f"Payment {reference} confirmed: e-boda charge scheduled.")


def fulfil(reference: str, fulfilled_by: str, channel: str | None = None) -> bool:
    """Mark a pending payment paid and start charging. Idempotent.

    Returns True only the first time; every later call (duplicate webhook,
    verify after webhook, page refresh) is a no-op.
    """
    if not store.claim_payment(reference, "pending", "paid", fulfilled_by, channel):
        return False
    p = store.get_payment(reference)
    if p is not None:
        _start_charge(reference, float(p["sim_wh"]))
    return True


def _check_charge(p: dict[str, Any], data: dict[str, Any]) -> str | None:
    """Return a problem description if Paystack's charge doesn't match ours."""
    if str(data.get("status")) != "success":
        return f"status {data.get('status')}"
    if int(data.get("amount", -1)) != int(p["amount_subunits"]):
        return "amount mismatch"
    if str(data.get("currency", "")).upper() != p["currency"]:
        return "currency mismatch"
    return None


# -- API ------------------------------------------------------------------------
class InitIn(BaseModel):
    package_id: str = Field(description="Package id, e.g. 'topup' or 'full'")
    email: str = Field(default="rider@example.com", max_length=120)


class MpesaIn(BaseModel):
    package_id: str = Field(description="Package id, e.g. 'topup' or 'full'")
    phone: str = Field(description="Kenyan M-Pesa number: 07.., 01.., 2547.. or +2547..", max_length=20)
    email: str = Field(default="rider@example.com", max_length=120)


DEFAULT_EMAIL = "rider@example.com"
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")


def clean_email(raw: str | None) -> str:
    """Paystack needs a valid email; fall back to a demo address instead of failing."""
    e = (raw or "").strip()
    return e if _EMAIL_RE.match(e) else DEFAULT_EMAIL


def normalize_ke_phone(raw: str) -> str | None:
    """Return +2547XXXXXXXX / +2541XXXXXXXX, or None if it isn't a Kenyan mobile."""
    digits = re.sub(r"[\s\-().]", "", raw or "")
    if digits.startswith("+"):
        digits = digits[1:]
    if not digits.isdigit():
        return None
    if digits.startswith("254"):
        digits = digits[3:]
    elif digits.startswith("0"):
        digits = digits[1:]
    if len(digits) == 9 and digits[0] in "71":
        return f"+254{digits}"
    return None


def mask_phone(phone: str) -> str:
    return f"{phone[:4]} {phone[4:7]} *** {phone[-3:]}" if len(phone) >= 10 else "***"


class SimulateIn(BaseModel):
    package_id: str = "topup"
    email: str = Field(default="rider@example.com", max_length=120)


@router.get("/config", summary="Payment config, packages and live price")
def config() -> dict[str, Any]:
    mode = key_mode()
    pk = public_key()
    return {
        "enabled": mode == "test",
        "mode": mode,
        "public_key": pk if (mode == "test" and pk and pk.startswith("pk_test_")) else None,
        "currency": CURRENCY,
        "callback_url": callback_url(),
        "public_base_url": public_base_url(),
        "sim_wh_per_kwh": SIM_WH_PER_KWH,
        "mpesa_provider": "daraja" if daraja_cfg() else ("paystack" if mode == "test" else None),
        "mpesa_enabled": bool(daraja_cfg()) or mode == "test",
        "card_enabled": mode == "test",
        "paystack_enabled": mode == "test",
        "daraja_sandbox_amount": (daraja_cfg() or {}).get("amount"),
        "note": "TEST MODE: no real money. Prices are illustrative.",
        **current_pricing(),
    }


@router.post("/initialize", summary="Start a Paystack test transaction")
def initialize(body: InitIn) -> dict[str, Any]:
    mode = key_mode()
    if mode == "live":
        raise HTTPException(status_code=403, detail="Live Paystack keys detected: payments are disabled in this demo.")
    if mode != "test":
        raise HTTPException(status_code=503, detail={"offline": True, "message": "Paystack test keys are not configured."})
    pkg, amount_kes = _price(body.package_id)
    subunits = int(round(amount_kes * 100))
    reference = f"SOL-{uuid.uuid4().hex[:16]}"
    email = clean_email(body.email)
    store.insert_payment(reference, body.package_id, pkg["kwh"], pkg["kwh"] * SIM_WH_PER_KWH,
                         amount_kes, subunits, email, mode="test")
    try:
        res = paystack_request("POST", "/transaction/initialize", {
            "email": email,
            "amount": subunits,
            "currency": CURRENCY,
            "reference": reference,
            "callback_url": callback_url(),
            "channels": ["card", "mobile_money"],
            "metadata": {
                "package": body.package_id,
                "kwh": pkg["kwh"],
                "project": "Solaris Grid AI demo",
                "custom_fields": [
                    {"display_name": "Package", "variable_name": "package", "value": pkg["label"]},
                    {"display_name": "Energy", "variable_name": "kwh", "value": f"{pkg['kwh']} kWh"},
                ],
            },
        })
    except PaystackUnreachable:
        store.set_payment_status(reference, "failed")
        raise HTTPException(status_code=503, detail={"offline": True, "message": "Paystack is unreachable (no internet?)."}) from None
    except PaystackError as exc:
        store.set_payment_status(reference, "failed")
        raise HTTPException(status_code=502, detail={"offline": False, "message": f"Paystack error: {exc}"}) from None
    data = res.get("data") or {}
    return {
        "reference": reference,
        "access_code": data.get("access_code"),
        "authorization_url": data.get("authorization_url"),
        "amount_kes": amount_kes,
        "kwh": pkg["kwh"],
        "package_label": pkg["label"],
        "currency": CURRENCY,
        "mode": "test",
    }


TEST_MPESA_NUMBER = "0710 000 000"


def _mpesa_error(reason: str) -> dict[str, Any]:
    """Turn Paystack's decline text into something a presenter can act on."""
    if "test mobile money number" in reason.lower():
        return {
            "offline": False,
            "sandbox_number_required": True,
            "test_number": TEST_MPESA_NUMBER,
            "message": (
                "Paystack's sandbox only accepts its test number, so it does not send prompts to real phones. "
                f"Use {TEST_MPESA_NUMBER} for the demo (it approves instantly). Real prompts need live Paystack keys."
            ),
            "paystack_reason": reason,
        }
    return {"offline": False, "message": f"M-Pesa: {reason}", "paystack_reason": reason}


# Paystack statuses that mean "the customer still has to act / wait".
MPESA_WAITING = {"pay_offline", "pending", "ongoing", "processing", "send_otp", "send_pin", "send_phone"}


PAYSTACK_TEST_PHONE = "+254710000000"
DARAJA_TIMEOUT_S = 120
_last_query: dict[str, float] = {}  # reference -> last STK query time (sandbox rate limits)


def daraja_cfg() -> dict[str, Any] | None:
    return daraja.config(_env())


def daraja_callback_url(cfg: dict[str, Any]) -> str:
    base = public_base_url()
    # Path deliberately avoids words like "mpesa"/"safaricom", which Daraja is reported to reject in callback URLs.
    return f"{base}/api/pay/stk/cb/{daraja.callback_token(cfg)}" if base else "https://example.com/solaris-no-tunnel"


@router.post("/mpesa", summary="Send an M-Pesa payment prompt (STK push) to a phone")
def mpesa(body: MpesaIn) -> dict[str, Any]:
    """Real Safaricom numbers go to Daraja sandbox (real PIN prompt, KES 1).
    Paystack's test number 0710 000 000 (or no Daraja keys) goes to Paystack test mode."""
    phone = normalize_ke_phone(body.phone)
    if phone is None:
        raise HTTPException(status_code=400, detail={"offline": False, "message": "Enter a Kenyan M-Pesa number, e.g. 0712 345 678."})
    cfg = daraja_cfg()
    if cfg is not None and phone != PAYSTACK_TEST_PHONE:
        return _mpesa_daraja(body, phone, cfg)
    if cfg is not None and key_mode() != "test":
        # Daraja-only mode: 0710 000 000 is a Paystack test number, but on Daraja it could be a
        # real stranger's phone. Never prompt it.
        raise HTTPException(status_code=400, detail={
            "offline": False,
            "message": "0710 000 000 is Paystack's test number. Enter your own Safaricom number to get the PIN prompt."})
    return _mpesa_paystack(body, phone)


def _mpesa_daraja(body: MpesaIn, phone: str, cfg: dict[str, Any]) -> dict[str, Any]:
    pkg, amount_kes = _price(body.package_id)
    charged = int(cfg["amount"])
    reference = f"SOL-{uuid.uuid4().hex[:16]}"
    store.insert_payment(reference, body.package_id, pkg["kwh"], pkg["kwh"] * SIM_WH_PER_KWH,
                         amount_kes, charged * 100, clean_email(body.email), mode="test")
    store.set_payment_note(reference, f"Daraja sandbox prompt for KES {charged} (package price KES {amount_kes:g})")
    try:
        res = daraja.stk_push(cfg, phone[1:], charged, daraja_callback_url(cfg))
    except daraja.DarajaUnreachable as exc:
        store.set_payment_status(reference, "failed")
        store.set_payment_note(reference, f"Safaricom sandbox unavailable: {exc}")
        if key_mode() == "test":
            raise HTTPException(status_code=503, detail={
                "offline": False, "sandbox_number_required": True, "test_number": TEST_MPESA_NUMBER,
                "message": (f"Safaricom's sandbox didn't respond ({exc}). Try again, or use {TEST_MPESA_NUMBER} "
                            "(Paystack test number, approves instantly)."),
            }) from None
        raise HTTPException(status_code=503, detail={
            "offline": True,
            "message": f"Safaricom's sandbox didn't respond ({exc}). Try again, or use Simulate payment for the demo.",
        }) from None
    except daraja.DarajaError as exc:
        store.set_payment_status(reference, "failed")
        store.set_payment_note(reference, f"Safaricom: {exc}")
        raise HTTPException(status_code=402, detail={"offline": False, "message": f"Safaricom: {exc}"}) from None
    store.set_payment_provider(reference, "daraja", str(res["CheckoutRequestID"]))
    return {
        "reference": reference,
        "provider": "daraja",
        "phone": mask_phone(phone),
        "amount_kes": amount_kes,
        "charged_kes": charged,
        "kwh": pkg["kwh"],
        "package_label": pkg["label"],
        "paystack_status": "pay_offline",
        "display_text": str(res.get("CustomerMessage") or "Enter your M-Pesa PIN on your phone to approve.")
        + f" (Sandbox prompt: KES {charged}.)",
        "timeout_s": DARAJA_TIMEOUT_S,
        "payment": _public(store.get_payment(reference)),
    }


def _daraja_settle(reference: str, result_code: Any, result_desc: str | None, by: str) -> bool:
    """Apply a final Daraja result. Returns True if this call started the charge."""
    if str(result_code) == "0":
        return fulfil(reference, by, "mpesa")
    if store.claim_payment(reference, "pending", "failed", by, "mpesa"):
        store.set_payment_note(reference, f"Safaricom: {result_desc or 'payment not completed'}")
    return False


@router.post("/stk/cb/{token}", summary="Safaricom Daraja STK callback (secret path)", include_in_schema=False)
async def daraja_callback(token: str, request: Request) -> dict[str, Any]:
    cfg = daraja_cfg()
    if cfg is None or not daraja.valid_callback_token(cfg, token):
        raise HTTPException(status_code=404, detail="Not found")
    try:
        cb = daraja.parse_callback(await request.json())
    except ValueError:
        return {"ResultCode": 0, "ResultDesc": "Ignored"}
    p = store.payment_by_provider_ref(str(cb["checkout_request_id"] or ""))
    if p is None or p["status"] != "pending":
        return {"ResultCode": 0, "ResultDesc": "Accepted"}
    if str(cb["result_code"]) == "0":
        expected = int(p["amount_subunits"]) / 100
        if cb["amount"] is not None and float(cb["amount"]) != expected:
            store.set_payment_status(p["reference"], "mismatch")
            store.set_payment_note(p["reference"], f"Amount mismatch: got KES {cb['amount']}, expected KES {expected:g}")
            return {"ResultCode": 0, "ResultDesc": "Accepted"}
        # Callbacks are unsigned: confirm with Safaricom before charging (unless the sandbox is unreachable).
        try:
            q = daraja.stk_query(cfg, str(cb["checkout_request_id"]))
            if not daraja.is_pending(q) and str(q.get("ResultCode")) != "0":
                _daraja_settle(p["reference"], q.get("ResultCode"), q.get("ResultDesc"), "daraja-callback")
                return {"ResultCode": 0, "ResultDesc": "Accepted"}
        except (daraja.DarajaUnreachable, daraja.DarajaError):
            pass
        if cb["receipt"]:
            store.set_payment_note(p["reference"], f"M-Pesa receipt {cb['receipt']} (Daraja sandbox, KES {expected:g})")
    _daraja_settle(p["reference"], cb["result_code"], cb["result_desc"], "daraja-callback")
    return {"ResultCode": 0, "ResultDesc": "Accepted"}


def _verify_daraja(p: dict[str, Any]) -> dict[str, Any]:
    ref = p["reference"]
    if p["status"] != "pending" or not p.get("provider_ref"):
        return {"payment": _public(p), "fulfilled_now": False, "message": p.get("note")}
    cfg = daraja_cfg()
    now = time.time()
    if cfg is None or now - _last_query.get(ref, 0.0) < 8.0:
        return {"payment": _public(p), "fulfilled_now": False, "paystack_status": "pending"}
    _last_query[ref] = now
    try:
        q = daraja.stk_query(cfg, str(p["provider_ref"]))
    except (daraja.DarajaUnreachable, daraja.DarajaError):
        return {"payment": _public(p), "fulfilled_now": False, "paystack_status": "pending"}
    if daraja.is_pending(q):
        return {"payment": _public(p), "fulfilled_now": False, "paystack_status": "pending"}
    started = _daraja_settle(ref, q.get("ResultCode"), q.get("ResultDesc"), "daraja-query")
    p2 = store.get_payment(ref) or p
    return {"payment": _public(p2), "fulfilled_now": started, "message": p2.get("note")}


def _mpesa_paystack(body: MpesaIn, phone: str) -> dict[str, Any]:
    mode = key_mode()
    if mode == "live":
        raise HTTPException(status_code=403, detail="Live Paystack keys detected: payments are disabled in this demo.")
    if mode != "test":
        raise HTTPException(status_code=503, detail={"offline": True, "message": "Paystack test keys are not configured."})
    pkg, amount_kes = _price(body.package_id)
    subunits = int(round(amount_kes * 100))
    reference = f"SOL-{uuid.uuid4().hex[:16]}"
    email = clean_email(body.email)
    store.insert_payment(reference, body.package_id, pkg["kwh"], pkg["kwh"] * SIM_WH_PER_KWH,
                         amount_kes, subunits, email, mode="test")
    try:
        res = paystack_request("POST", "/charge", {
            "email": email,
            "amount": str(subunits),
            "currency": CURRENCY,
            "reference": reference,
            "mobile_money": {"phone": phone, "provider": "mpesa"},
            "metadata": {"package": body.package_id, "kwh": pkg["kwh"], "project": "Solaris Grid AI demo"},
        })
    except PaystackUnreachable:
        store.set_payment_status(reference, "failed")
        raise HTTPException(status_code=503, detail={"offline": True, "message": "Paystack is unreachable (no internet?)."}) from None
    except PaystackError as exc:
        store.set_payment_status(reference, "failed")
        reason = str(exc.data.get("gateway_response") or exc.data.get("message") or exc)
        raise HTTPException(status_code=402, detail=_mpesa_error(reason)) from None
    data = res.get("data") or {}
    status = str(data.get("status", ""))
    out: dict[str, Any] = {
        "reference": reference,
        "phone": mask_phone(phone),
        "amount_kes": amount_kes,
        "kwh": pkg["kwh"],
        "package_label": pkg["label"],
        "paystack_status": status,
        "display_text": data.get("display_text") or "Check your phone and enter your M-Pesa PIN to approve.",
        "timeout_s": 180,
    }
    if status == "success":
        # Instant approval (e.g. Paystack's test number): confirm with Paystack, then charge.
        try:
            v = paystack_request("GET", f"/transaction/verify/{reference}").get("data") or {}
        except (PaystackError, PaystackUnreachable):
            v = data
        problem = _check_charge(store.get_payment(reference) or {}, v)
        if problem is None:
            fulfil(reference, "mpesa", "mobile_money")
    elif status == "failed":
        store.set_payment_status(reference, "failed")
        msg = data.get("gateway_response") or data.get("message") or "M-Pesa payment failed."
        raise HTTPException(status_code=402, detail=_mpesa_error(str(msg)))
    out["payment"] = _public(store.get_payment(reference))
    return out


@router.get("/verify/{reference}", summary="Verify a payment and start charging")
def verify(reference: str) -> dict[str, Any]:
    p = store.get_payment(reference)
    if p is None:
        raise HTTPException(status_code=404, detail="Unknown payment reference")
    if p.get("provider") == "daraja":
        return _verify_daraja(p)
    if p["status"] in ("paid", "simulated", "mismatch"):
        return {"payment": _public(p), "fulfilled_now": False}
    try:
        res = paystack_request("GET", f"/transaction/verify/{reference}")
    except PaystackUnreachable:
        raise HTTPException(status_code=503, detail={"offline": True, "message": "Paystack is unreachable."}) from None
    except PaystackError as exc:
        if p["status"] == "pending":
            return {"payment": _public(p), "fulfilled_now": False,
                    "paystack_status": "unknown", "message": str(exc)}
        raise HTTPException(status_code=502, detail={"offline": False, "message": f"Paystack error: {exc}"}) from None
    data = res.get("data") or {}
    problem = _check_charge(p, data)
    if problem is None:
        now = fulfil(reference, "verify", data.get("channel"))
        return {"payment": _public(store.get_payment(reference)), "fulfilled_now": now}
    if problem in ("amount mismatch", "currency mismatch"):
        store.set_payment_status(reference, "mismatch")
        raise HTTPException(status_code=409, detail=f"Payment rejected: {problem}")
    if str(data.get("status")) == "failed":
        store.set_payment_status(reference, "failed")
    return {"payment": _public(store.get_payment(reference)), "fulfilled_now": False,
            "paystack_status": data.get("status"),
            "message": data.get("gateway_response") or data.get("message")}


def valid_signature(raw: bytes, signature: str | None, key: str) -> bool:
    if not signature:
        return False
    expected = hmac.new(key.encode(), raw, hashlib.sha512).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


@router.post("/webhook", summary="Paystack webhook (signed)")
async def webhook(request: Request) -> dict[str, Any]:
    raw = await request.body()
    sk = secret_key()
    if not sk:
        raise HTTPException(status_code=503, detail="Paystack not configured")
    if not valid_signature(raw, request.headers.get("x-paystack-signature"), sk):
        raise HTTPException(status_code=401, detail="Invalid signature")
    try:
        event = json.loads(raw)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid JSON") from None
    kind = event.get("event")
    data = event.get("data") or {}
    if kind != "charge.success":
        return {"received": True, "handled": False, "event": kind}
    reference = str(data.get("reference", ""))
    p = store.get_payment(reference)
    if p is None:
        log.warning("webhook for unknown reference %s ignored", reference)
        return {"received": True, "handled": False, "reason": "unknown reference"}
    problem = _check_charge(p, data)
    if problem is not None:
        if p["status"] == "pending" and problem in ("amount mismatch", "currency mismatch"):
            store.set_payment_status(reference, "mismatch")
        log.warning("webhook for %s rejected: %s", reference, problem)
        return {"received": True, "handled": False, "reason": problem}
    now = fulfil(reference, "webhook", data.get("channel"))
    return {"received": True, "handled": True, "fulfilled_now": now}


@router.post("/simulate", summary="Offline demo payment (no Paystack, clearly marked)")
def simulate(body: SimulateIn) -> dict[str, Any]:
    pkg, amount_kes = _price(body.package_id)
    reference = f"SIM-{uuid.uuid4().hex[:16]}"
    store.insert_payment(reference, body.package_id, pkg["kwh"], pkg["kwh"] * SIM_WH_PER_KWH,
                         amount_kes, int(round(amount_kes * 100)), body.email or "rider@example.com",
                         mode="simulated", status="pending")
    if store.claim_payment(reference, "pending", "simulated", "simulate", "simulated"):
        _start_charge(reference, pkg["kwh"] * SIM_WH_PER_KWH)
    return {"payment": _public(store.get_payment(reference)), "fulfilled_now": True}


@router.get("/list", summary="Recent payments and revenue (test mode)")
def list_payments(limit: int = 15) -> dict[str, Any]:
    limit = max(1, min(100, limit))
    return {
        "payments": [_public(p) for p in store.recent_payments(limit)],
        "totals": store.payment_totals(),
        "mode": key_mode(),
        "note": "TEST MODE: no real money. Simulated payments are counted separately.",
    }


@router.get("/ev-status", summary="Current e-boda charging state (for the rider page)")
def ev_status() -> dict[str, Any]:
    cur = state.current or state.tick()
    alloc = cur.get("allocation") or {}
    return {
        "sim_hour": cur.get("sim_hour"),
        "ev": dict(state.ev),
        "ev_w": alloc.get("ev", 0.0),
        "headline": alloc.get("headline"),
        "reason": alloc.get("reason"),
        "ts": time.time(),
    }
