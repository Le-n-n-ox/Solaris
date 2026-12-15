"""Safaricom Daraja (M-Pesa Express / STK push), SANDBOX ONLY.

Why: Paystack's test mode never prompts a real phone (it only accepts its test
number). Daraja's sandbox sends a real STK PIN prompt to a real Safaricom
number, which is what the demo needs. Card payments stay on Paystack.

Safety:
- Only the sandbox host is ever called; there is no production switch.
- Every sandbox prompt requests DARAJA_SANDBOX_AMOUNT (default KES 1),
  whatever package is chosen, because reports differ on whether sandbox
  approvals deduct real money.
- Callbacks are not signed by Safaricom, so the callback URL carries a secret
  path token (derived from the consumer secret) and every success is
  double-checked with the STK query API before charging starts.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

SANDBOX = "https://sandbox.safaricom.co.ke"
DEFAULT_SHORTCODE = "174379"  # Safaricom's public Lipa Na M-Pesa sandbox paybill
EAT = timezone(timedelta(hours=3))

_token: dict[str, Any] = {"value": None, "exp": 0.0}
_lock = threading.Lock()


class DarajaUnreachable(Exception):
    """Network failure or Safaricom sandbox busy/unavailable."""


class DarajaError(Exception):
    """Safaricom rejected the request."""


def config(env: dict[str, str]) -> dict[str, Any] | None:
    key = env.get("DARAJA_CONSUMER_KEY", "").strip()
    secret = env.get("DARAJA_CONSUMER_SECRET", "").strip()
    passkey = env.get("DARAJA_PASSKEY", "").strip()
    if not (key and secret and passkey):
        return None
    try:
        amount = max(1, int(float(env.get("DARAJA_SANDBOX_AMOUNT", "1") or 1)))
    except ValueError:
        amount = 1
    return {
        "key": key,
        "secret": secret,
        "passkey": passkey,
        "shortcode": env.get("DARAJA_SHORTCODE", DEFAULT_SHORTCODE).strip() or DEFAULT_SHORTCODE,
        "amount": amount,
    }


def callback_token(cfg: dict[str, Any]) -> str:
    """Secret, stable path token for the callback URL (no extra env var needed)."""
    return hmac.new(cfg["secret"].encode(), b"solaris-stk-callback", hashlib.sha256).hexdigest()[:32]


def valid_callback_token(cfg: dict[str, Any], token: str) -> bool:
    return hmac.compare_digest(callback_token(cfg), token or "")


def _http(method: str, path: str, **kw: Any) -> httpx.Response:
    try:
        return httpx.request(method, f"{SANDBOX}{path}", timeout=25.0, **kw)
    except httpx.HTTPError as exc:
        raise DarajaUnreachable(type(exc).__name__) from None


def access_token(cfg: dict[str, Any]) -> str:
    with _lock:
        if _token["value"] and time.time() < _token["exp"] - 60:
            return str(_token["value"])
        r = _http("GET", "/oauth/v1/generate?grant_type=client_credentials", auth=(cfg["key"], cfg["secret"]))
        try:
            body = r.json()
        except ValueError:
            raise DarajaUnreachable(f"token HTTP {r.status_code}") from None
        if r.status_code != 200 or not body.get("access_token"):
            raise DarajaError(str(body.get("errorMessage") or f"token HTTP {r.status_code}"))
        _token["value"] = body["access_token"]
        _token["exp"] = time.time() + float(body.get("expires_in", 3599))
        return str(_token["value"])


def _password(cfg: dict[str, Any]) -> tuple[str, str]:
    ts = datetime.now(EAT).strftime("%Y%m%d%H%M%S")
    raw = f"{cfg['shortcode']}{cfg['passkey']}{ts}".encode()
    return base64.b64encode(raw).decode(), ts


def _post(cfg: dict[str, Any], path: str, payload: dict[str, Any]) -> dict[str, Any]:
    r = _http("POST", path, json=payload, headers={"Authorization": f"Bearer {access_token(cfg)}"})
    try:
        body = r.json()
    except ValueError:
        raise DarajaUnreachable(f"HTTP {r.status_code}") from None
    if r.status_code >= 500 and not body.get("ResultCode"):
        # Sandbox "system busy" / "transaction is being processed" come back as 500s.
        msg = str(body.get("errorMessage") or f"HTTP {r.status_code}")
        if "being processed" in msg.lower():
            return {"pending": True, "errorMessage": msg}
        raise DarajaUnreachable(msg)
    if r.status_code >= 400:
        raise DarajaError(str(body.get("errorMessage") or f"HTTP {r.status_code}"))
    return body


def stk_push(cfg: dict[str, Any], phone_254: str, amount: int, callback_url: str) -> dict[str, Any]:
    """Send the PIN prompt. phone_254 is 2547XXXXXXXX (no plus sign)."""
    password, ts = _password(cfg)
    body = _post(cfg, "/mpesa/stkpush/v1/processrequest", {
        "BusinessShortCode": cfg["shortcode"],
        "Password": password,
        "Timestamp": ts,
        "TransactionType": "CustomerPayBillOnline",
        "Amount": amount,
        "PartyA": phone_254,
        "PartyB": cfg["shortcode"],
        "PhoneNumber": phone_254,
        "CallBackURL": callback_url,
        "AccountReference": "Solaris",
        "TransactionDesc": "EbodaCharge",
    })
    if str(body.get("ResponseCode")) != "0" or not body.get("CheckoutRequestID"):
        raise DarajaError(str(body.get("ResponseDescription") or body.get("errorMessage") or "STK push rejected"))
    return body


def stk_query(cfg: dict[str, Any], checkout_request_id: str) -> dict[str, Any]:
    """Returns {"pending": True} while the rider hasn't answered, else ResultCode/ResultDesc."""
    password, ts = _password(cfg)
    return _post(cfg, "/mpesa/stkpushquery/v1/query", {
        "BusinessShortCode": cfg["shortcode"],
        "Password": password,
        "Timestamp": ts,
        "CheckoutRequestID": checkout_request_id,
    })


# Daraja answers queries for unanswered prompts with these instead of a final result.
_PENDING_CODES = {"4999", "500.001.1001"}


def is_pending(q: dict[str, Any]) -> bool:
    """True while the rider hasn't approved/declined yet (or the sandbox hasn't settled)."""
    if q.get("pending") or q.get("ResultCode") is None:
        return True
    code = str(q.get("ResultCode"))
    desc = str(q.get("ResultDesc") or q.get("errorMessage") or "").lower()
    return code in _PENDING_CODES or "under processing" in desc or "being processed" in desc


def parse_callback(payload: dict[str, Any]) -> dict[str, Any]:
    cb = ((payload or {}).get("Body") or {}).get("stkCallback") or {}
    items = {i.get("Name"): i.get("Value") for i in ((cb.get("CallbackMetadata") or {}).get("Item") or []) if isinstance(i, dict)}
    return {
        "checkout_request_id": cb.get("CheckoutRequestID"),
        "result_code": cb.get("ResultCode"),
        "result_desc": cb.get("ResultDesc"),
        "amount": items.get("Amount"),
        "receipt": items.get("MpesaReceiptNumber"),
    }
