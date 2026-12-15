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
    yield
    store.set_db_path(None)


class FakePaystack:
    """Records calls and answers like Paystack's API."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict | None]] = []
        self.verify_data: dict = {}

    def __call__(self, method, path, payload=None):
        self.calls.append((method, path, payload))
        if path == "/transaction/initialize":
            return {"status": True, "data": {
                "access_code": "AC_test", "reference": payload["reference"],
                "authorization_url": "https://checkout.paystack.com/AC_test"}}
        if path.startswith("/transaction/verify/"):
            return {"status": True, "data": self.verify_data}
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
