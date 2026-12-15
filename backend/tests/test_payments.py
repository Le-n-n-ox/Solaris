"""Paystack payment flow: signatures, idempotency, server-side pricing, no leaks.

Paystack's HTTP API is mocked; no network is used.
"""

from __future__ import annotations

import hashlib
import hmac
import json

import pytest

from app import payments, store
from app.sim import state

FAKE_SK = "sk_test_unit_" + "x" * 20
FAKE_PK = "pk_test_unit_" + "y" * 20


@pytest.fixture(autouse=True)
def _paystack_env(monkeypatch, tmp_path):
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", FAKE_SK)
    monkeypatch.setenv("PAYSTACK_PUBLIC_KEY", FAKE_PK)
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://demo.example.test")
    store.init_db(tmp_path / "pay.db")
    # Paystack tests run without Daraja; the Daraja tests below switch it on with fake config.
    monkeypatch.setattr(payments, "daraja_cfg", lambda: None)
    payments._last_query.clear()
    yield
    store.set_db_path(None)


class FakePaystack:
    """Records calls and answers like Paystack's API."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict | None]] = []
        self.verify_data: dict = {}
        self.charge_data: dict = {"status": "pay_offline", "display_text": "Please complete authorization process on your mobile phone"}
        self.last_charge: dict | None = None

    def __call__(self, method, path, payload=None):
        self.calls.append((method, path, payload))
        if path == "/transaction/initialize":
            return {"status": True, "data": {
                "access_code": "AC_test", "reference": payload["reference"],
                "authorization_url": "https://checkout.paystack.com/AC_test"}}
        if path.startswith("/transaction/verify/"):
            return {"status": True, "data": self.verify_data}
        if path == "/charge":
            self.last_charge = payload
            return {"status": True, "data": {"reference": payload["reference"], **self.charge_data}}
        raise AssertionError(path)


@pytest.fixture()
def fake(monkeypatch):
    f = FakePaystack()
    monkeypatch.setattr(payments, "paystack_request", f)
    return f


def _sign(body: bytes, key: str = FAKE_SK) -> str:
    return hmac.new(key.encode(), body, hashlib.sha512).hexdigest()


def _init(client, package="topup", **extra):
    r = client.post("/payments/initialize", json={"package_id": package, **extra})
    assert r.status_code == 200, r.text
    return r.json()


def _event(ref, amount, currency="KES", status="success"):
    return json.dumps({"event": "charge.success", "data": {
        "reference": ref, "amount": amount, "currency": currency,
        "status": status, "channel": "card"}}).encode()


def test_config_exposes_public_key_only(client):
    r = client.get("/payments/config")
    body = r.json()
    assert body["enabled"] is True and body["mode"] == "test"
    assert body["public_key"] == FAKE_PK
    assert body["callback_url"] == "https://demo.example.test/payment/callback"
    assert FAKE_SK not in r.text and "sk_test_" not in r.text


def test_price_is_computed_on_server(client, fake):
    # The browser cannot choose the amount: extra fields are ignored.
    out = _init(client, "full", amount=1, amount_kes=1)
    per_kwh = payments.current_pricing()["price_per_kwh_kes"]
    assert out["amount_kes"] == pytest.approx(3.0 * per_kwh)
    sent = fake.calls[0][2]
    assert sent["amount"] == int(round(3.0 * per_kwh * 100))
    assert sent["currency"] == "KES"
    assert sent["callback_url"] == "https://demo.example.test/payment/callback"


def test_unknown_package_rejected(client, fake):
    r = client.post("/payments/initialize", json={"package_id": "free-energy"})
    assert r.status_code == 400


def test_webhook_signature_required(client, fake):
    ref = _init(client)["reference"]
    amount = store.get_payment(ref)["amount_subunits"]
    body = _event(ref, amount)
    assert client.post("/payments/webhook", content=body).status_code == 401
    bad = client.post("/payments/webhook", content=body,
                      headers={"x-paystack-signature": _sign(body, "sk_test_wrong")})
    assert bad.status_code == 401
    assert store.get_payment(ref)["status"] == "pending"
    assert not state.ev["active"]


def test_valid_webhook_fulfils_once(client, fake):
    ref = _init(client)["reference"]
    amount = store.get_payment(ref)["amount_subunits"]
    body = _event(ref, amount)
    hdr = {"x-paystack-signature": _sign(body)}
    first = client.post("/payments/webhook", content=body, headers=hdr).json()
    assert first["handled"] and first["fulfilled_now"]
    assert state.ev["active"]
    session_wh = state.ev["session_wh"]
    sessions_before = store.latest_ev_session()["id"]

    # Duplicate webhook (Paystack retries) -> no second session, no extra energy.
    dup = client.post("/payments/webhook", content=body, headers=hdr).json()
    assert dup["fulfilled_now"] is False
    # Verify after webhook -> still exactly one fulfilment.
    fake.verify_data = {"status": "success", "amount": amount, "currency": "KES"}
    v = client.get(f"/payments/verify/{ref}").json()
    assert v["fulfilled_now"] is False and v["payment"]["status"] == "paid"
    assert state.ev["session_wh"] == session_wh
    assert store.latest_ev_session()["id"] == sessions_before


def test_verify_then_webhook_fulfils_once(client, fake):
    ref = _init(client)["reference"]
    amount = store.get_payment(ref)["amount_subunits"]
    fake.verify_data = {"status": "success", "amount": amount, "currency": "KES", "channel": "card"}
    v = client.get(f"/payments/verify/{ref}").json()
    assert v["fulfilled_now"] is True and v["payment"]["status"] == "paid"
    assert v["payment"]["fulfilled_by"] == "verify"
    body = _event(ref, amount)
    w = client.post("/payments/webhook", content=body,
                    headers={"x-paystack-signature": _sign(body)}).json()
    assert w["fulfilled_now"] is False


def test_amount_mismatch_rejected(client, fake):
    ref = _init(client)["reference"]
    fake.verify_data = {"status": "success", "amount": 100, "currency": "KES"}
    r = client.get(f"/payments/verify/{ref}")
    assert r.status_code == 409
    assert store.get_payment(ref)["status"] == "mismatch"
    assert not state.ev["active"]


def test_webhook_amount_mismatch_not_fulfilled(client, fake):
    ref = _init(client)["reference"]
    body = _event(ref, 100)
    w = client.post("/payments/webhook", content=body,
                    headers={"x-paystack-signature": _sign(body)}).json()
    assert w["handled"] is False and w["reason"] == "amount mismatch"
    assert store.get_payment(ref)["status"] == "mismatch"
    assert not state.ev["active"]


def test_unpaid_verify_does_not_fulfil(client, fake):
    ref = _init(client)["reference"]
    fake.verify_data = {"status": "abandoned", "amount": 0, "currency": "KES"}
    v = client.get(f"/payments/verify/{ref}").json()
    assert v["fulfilled_now"] is False and v["payment"]["status"] == "pending"
    assert not state.ev["active"]


def test_live_keys_are_refused(client, fake, monkeypatch):
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", "sk_live_" + "z" * 20)
    r = client.post("/payments/initialize", json={"package_id": "topup"})
    assert r.status_code == 403
    assert fake.calls == []
    assert client.get("/payments/config").json()["public_key"] is None


def test_simulated_payment_is_labelled(client):
    out = client.post("/payments/simulate", json={"package_id": "topup"}).json()
    assert out["payment"]["status"] == "simulated"
    assert out["payment"]["reference"].startswith("SIM-")
    assert state.ev["active"]
    totals = client.get("/payments/list").json()["totals"]
    assert totals["simulated_count"] == 1 and totals["paid_count"] == 0


@pytest.mark.parametrize("path", ["/payments/config", "/payments/list", "/payments/ev-status"])
def test_secret_never_in_responses(client, path):
    r = client.get(path)
    assert r.status_code == 200
    assert FAKE_SK not in r.text
    assert "sk_test_" not in r.text and "sk_live_" not in r.text


# -- M-Pesa STK push --------------------------------------------------------
def _mpesa(client, phone="0712 345 678", package="topup"):
    return client.post("/payments/mpesa", json={"package_id": package, "phone": phone})


def test_mpesa_invalid_phone_rejected(client, fake):
    r = _mpesa(client, phone="12345")
    assert r.status_code == 400
    assert fake.calls == []


def test_mpesa_prompt_then_webhook_fulfils_once(client, fake):
    r = _mpesa(client)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["paystack_status"] == "pay_offline"
    assert out["payment"]["status"] == "pending"
    sent = fake.last_charge
    assert sent["mobile_money"] == {"phone": "+254712345678", "provider": "mpesa"}
    assert sent["currency"] == "KES" and sent["amount"] == str(store.get_payment(out["reference"])["amount_subunits"])
    # Full number is never echoed back to the browser.
    assert "712345678" not in r.text and out["phone"].endswith("678")
    assert not state.ev["active"]

    ref = out["reference"]
    amount = store.get_payment(ref)["amount_subunits"]
    body = _event(ref, amount)
    hdr = {"x-paystack-signature": _sign(body)}
    assert client.post("/payments/webhook", content=body, headers=hdr).json()["fulfilled_now"] is True
    assert state.ev["active"]
    assert client.post("/payments/webhook", content=body, headers=hdr).json()["fulfilled_now"] is False


def test_mpesa_pending_verify_stays_pending(client, fake):
    ref = _mpesa(client).json()["reference"]
    fake.verify_data = {"status": "ongoing", "amount": 0, "currency": "KES"}
    v = client.get(f"/payments/verify/{ref}").json()
    assert v["payment"]["status"] == "pending" and not state.ev["active"]


def test_mpesa_instant_success_fulfils(client, fake):
    fake.charge_data = {"status": "success"}
    per_kwh = payments.current_pricing()["price_per_kwh_kes"]
    fake.verify_data = {"status": "success", "amount": int(round(1.0 * per_kwh * 100)), "currency": "KES"}
    out = _mpesa(client, phone="+254 710 000 000").json()
    # Paystack's test number approves instantly: /mpesa confirms and charges in one call.
    assert out["payment"]["status"] == "paid" and out["payment"]["fulfilled_by"] == "mpesa"
    assert state.ev["active"]
    again = client.get(f"/payments/verify/{out['reference']}").json()
    assert again["fulfilled_now"] is False


def test_mpesa_failed_charge(client, fake):
    fake.charge_data = {"status": "failed", "gateway_response": "Insufficient funds"}
    r = _mpesa(client)
    assert r.status_code == 402
    assert "Insufficient funds" in r.text
    assert not state.ev["active"]


def test_invalid_email_falls_back_to_default(client, fake):
    # A phone number typed into the email box must not make Paystack reject the payment.
    _init(client, "topup", email="0111818170")
    assert fake.calls[0][2]["email"] == "rider@example.com"
    _mpesa(client, phone="0712345678")
    assert fake.last_charge["email"] == "rider@example.com"


def test_sandbox_decline_of_real_number_is_explained(client, monkeypatch):
    # Exactly what Paystack test mode answers for a real (non-test) M-Pesa number.
    def declined(method, path, payload=None):
        raise payments.PaystackError("Charge attempted", {
            "status": "failed",
            "gateway_response": "Declined. Please use the test mobile money number since you are doing a test transaction.",
        })
    monkeypatch.setattr(payments, "paystack_request", declined)
    r = _mpesa(client, phone="0712 345 678")
    assert r.status_code == 402
    detail = r.json()["detail"]
    assert detail["sandbox_number_required"] is True
    assert detail["test_number"] == "0710 000 000"
    assert "Charge attempted" not in detail["message"]
    assert not state.ev["active"]



# -- Safaricom Daraja (sandbox STK push) ---------------------------------------
from app import daraja  # noqa: E402

FAKE_DARAJA = {"key": "k", "secret": "daraja-secret", "passkey": "pk", "shortcode": "174379", "amount": 1}


class FakeDaraja:
    def __init__(self) -> None:
        self.pushes: list[dict] = []
        self.query_result: dict = {"pending": True}

    def push(self, cfg, phone, amount, callback_url):
        self.pushes.append({"phone": phone, "amount": amount, "callback_url": callback_url})
        return {"ResponseCode": "0", "CheckoutRequestID": f"ws_CO_{len(self.pushes)}",
                "CustomerMessage": "Success. Request accepted for processing"}

    def query(self, cfg, checkout_id):
        return dict(self.query_result)


@pytest.fixture()
def fdaraja(monkeypatch):
    f = FakeDaraja()
    monkeypatch.setattr(payments, "daraja_cfg", lambda: dict(FAKE_DARAJA))
    monkeypatch.setattr(daraja, "stk_push", f.push)
    monkeypatch.setattr(daraja, "stk_query", f.query)
    return f


def _cb(checkout_id, code=0, amount=1, receipt="TST123"):
    items = [{"Name": "Amount", "Value": amount}, {"Name": "MpesaReceiptNumber", "Value": receipt}]
    return {"Body": {"stkCallback": {"MerchantRequestID": "m", "CheckoutRequestID": checkout_id,
                                     "ResultCode": code, "ResultDesc": "ok" if code == 0 else "Request cancelled by user",
                                     **({"CallbackMetadata": {"Item": items}} if code == 0 else {})}}}


def _cb_path():
    return f"/payments/stk/cb/{daraja.callback_token(FAKE_DARAJA)}"


def test_daraja_real_number_sends_kes1_prompt(client, fake, fdaraja):
    out = _mpesa(client, phone="0712 345 678", package="full").json()
    assert out["provider"] == "daraja" and out["charged_kes"] == 1
    push = fdaraja.pushes[0]
    assert push["phone"] == "254712345678" and push["amount"] == 1
    assert push["callback_url"].startswith("https://demo.example.test/api/pay/stk/cb/")
    assert "mpesa" not in push["callback_url"].lower()
    assert fake.calls == []  # Paystack not involved
    assert out["payment"]["status"] == "pending" and not state.ev["active"]


def test_daraja_test_number_still_uses_paystack(client, fake, fdaraja):
    fake.charge_data = {"status": "pay_offline"}
    out = _mpesa(client, phone="0710 000 000").json()
    assert out.get("provider") != "daraja" and fdaraja.pushes == []
    assert fake.last_charge["mobile_money"]["phone"] == "+254710000000"


def test_daraja_callback_needs_secret_token(client, fdaraja):
    _mpesa(client)
    r = client.post("/payments/stk/cb/wrong-token", json=_cb("ws_CO_1"))
    assert r.status_code == 404 and not state.ev["active"]


def test_daraja_callback_success_fulfils_once(client, fdaraja):
    ref = _mpesa(client).json()["reference"]
    fdaraja.query_result = {"ResultCode": "0", "ResultDesc": "The service request is processed successfully."}
    r = client.post(_cb_path(), json=_cb("ws_CO_1"))
    assert r.json()["ResultCode"] == 0
    p = store.get_payment(ref)
    assert p["status"] == "paid" and p["fulfilled_by"] == "daraja-callback"
    assert "TST123" in (p["note"] or "")
    assert state.ev["active"]
    session_wh = state.ev["session_wh"]
    client.post(_cb_path(), json=_cb("ws_CO_1"))  # duplicate
    assert state.ev["session_wh"] == session_wh


def test_daraja_callback_rejected_if_query_disagrees(client, fdaraja):
    ref = _mpesa(client).json()["reference"]
    fdaraja.query_result = {"ResultCode": "1032", "ResultDesc": "Request cancelled by user"}
    client.post(_cb_path(), json=_cb("ws_CO_1"))  # forged "success"
    assert store.get_payment(ref)["status"] == "failed" and not state.ev["active"]


def test_daraja_callback_amount_mismatch(client, fdaraja):
    ref = _mpesa(client).json()["reference"]
    client.post(_cb_path(), json=_cb("ws_CO_1", amount=5))
    assert store.get_payment(ref)["status"] == "mismatch" and not state.ev["active"]


def test_daraja_cancelled_shows_reason(client, fdaraja):
    ref = _mpesa(client).json()["reference"]
    client.post(_cb_path(), json=_cb("ws_CO_1", code=1032))
    v = client.get(f"/payments/verify/{ref}").json()
    assert v["payment"]["status"] == "failed"
    assert "cancelled" in (v["message"] or "").lower()


def test_daraja_verify_polls_query(client, fdaraja):
    ref = _mpesa(client).json()["reference"]
    assert client.get(f"/payments/verify/{ref}").json()["payment"]["status"] == "pending"
    payments._last_query.clear()
    fdaraja.query_result = {"ResultCode": "0", "ResultDesc": "processed"}
    v = client.get(f"/payments/verify/{ref}").json()
    assert v["payment"]["status"] == "paid" and v["fulfilled_now"] is True
    assert state.ev["active"]


def test_daraja_unavailable_offers_test_number(client, fdaraja, monkeypatch):
    def busy(*a, **k):
        raise daraja.DarajaUnreachable("System is busy")
    monkeypatch.setattr(daraja, "stk_push", busy)
    r = _mpesa(client)
    assert r.status_code == 503
    assert r.json()["detail"]["sandbox_number_required"] is True


def test_daraja_secrets_never_returned(client, fdaraja):
    r = _mpesa(client)
    assert "daraja-secret" not in r.text and daraja.callback_token(FAKE_DARAJA) not in r.text
    assert "daraja-secret" not in client.get("/payments/config").text



def test_daraja_still_processing_is_not_a_failure(client, fdaraja):
    # Real sandbox reply while the rider hasn't entered the PIN yet.
    ref = _mpesa(client).json()["reference"]
    fdaraja.query_result = {"ResultCode": "4999", "ResultDesc": "The transaction is still under processing"}
    v = client.get(f"/payments/verify/{ref}").json()
    assert v["payment"]["status"] == "pending"



# -- Daraja-only mode (no Paystack keys) ----------------------------------------
@pytest.fixture()
def daraja_only(monkeypatch, fdaraja):
    monkeypatch.delenv("PAYSTACK_SECRET_KEY", raising=False)
    monkeypatch.delenv("PAYSTACK_PUBLIC_KEY", raising=False)
    monkeypatch.setattr(payments, "_env", lambda: {"PUBLIC_BASE_URL": "https://demo.example.test"})
    return fdaraja


def test_daraja_only_config(client, daraja_only):
    c = client.get("/payments/config").json()
    assert c["mpesa_enabled"] is True and c["card_enabled"] is False
    assert c["mpesa_provider"] == "daraja" and c["public_key"] is None


def test_daraja_only_real_number_works(client, daraja_only):
    out = _mpesa(client, phone="0712 345 678").json()
    assert out["provider"] == "daraja" and daraja_only.pushes[0]["phone"] == "254712345678"


def test_daraja_only_never_prompts_paystack_test_number(client, daraja_only):
    r = _mpesa(client, phone="0710 000 000")
    assert r.status_code == 400
    assert daraja_only.pushes == []


def test_daraja_only_busy_sandbox_offers_simulate(client, daraja_only, monkeypatch):
    def busy(*a, **k):
        raise daraja.DarajaUnreachable("System is busy")
    monkeypatch.setattr(daraja, "stk_push", busy)
    d = _mpesa(client).json()["detail"]
    assert d["offline"] is True and "sandbox_number_required" not in d
