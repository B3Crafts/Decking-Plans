# Pay-before-use: pending_payment flag on register/upgrade, POST /api/auth/cancel-signup and POST /api/auth/paid
import os
import uuid
import pytest
import requests


def _base():
    url = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")
    if not url:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    url = line.split("=", 1)[1].strip().strip('"')
    return url.rstrip("/")


BASE_URL = _base()
ADMIN = {"username": "bbengtson", "password": "Krummdeck"}
PW = "secret123"
CREATED = []


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _login(u, p):
    return requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": p}, timeout=20)


def _register(access, tag, promo=""):
    username = f"test_pp_{tag}_{uuid.uuid4().hex[:6]}"
    body = {"name": "TEST_PP", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": PW, "access": access}
    if promo:
        body["promo"] = promo
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    assert r.status_code == 200, r.text
    CREATED.append(username)
    return username, r.json()["access_token"]


def _me(tok):
    r = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20)
    return r


def _cancel(tok):
    return requests.post(f"{BASE_URL}/api/auth/cancel-signup", headers=_h(tok), timeout=20)


@pytest.fixture(scope="module")
def admin_tok():
    r = _login(**ADMIN) if False else _login(ADMIN["username"], ADMIN["password"])
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="module", autouse=True)
def cleanup(admin_tok):
    yield
    for u in CREATED:
        requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(admin_tok), timeout=20)


# Register flags
@pytest.mark.parametrize("access", ["leader", "member"])
def test_register_no_promo_pending(access):
    _, tok = _register(access, access[0])
    me = _me(tok).json()
    assert me["tier"] == "full" and me["pending_payment"] is True and me["fee_exempt"] is False


def test_register_promo_not_pending():
    _, tok = _register("leader", "pr", promo="KrummBoys")
    me = _me(tok).json()
    assert me["pending_payment"] is False and me["fee_exempt"] is True and me["tier"] == "full"
    r = _cancel(tok)
    assert r.status_code == 403


def test_register_guest_not_pending():
    _, tok = _register("guest", "g")
    me = _me(tok).json()
    assert me["pending_payment"] is False and me["tier"] == "guest"
    assert _cancel(tok).status_code == 403


def test_admin_cancel_403(admin_tok):
    assert _me(admin_tok).json()["pending_payment"] is False
    assert _cancel(admin_tok).status_code == 403
    assert _login(ADMIN["username"], ADMIN["password"]).status_code == 200


def test_cancel_unauthenticated_401():
    assert requests.post(f"{BASE_URL}/api/auth/cancel-signup", timeout=20).status_code == 401


# Cancel deletes a brand-new pending account
def test_cancel_new_leader_deletes():
    u, tok = _register("leader", "del")
    r = _cancel(tok)
    assert r.status_code == 200 and r.json() == {"deleted": True}
    assert _login(u, PW).status_code == 401
    assert _me(tok).status_code == 401
    # username freed for reuse
    body = {"name": "TEST_PP", "email": f"{u}@example.com", "business": "", "username": u, "password": PW, "access": "guest"}
    r2 = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    assert r2.status_code == 200


def test_cancel_new_member_deletes():
    u, tok = _register("member", "mdel")
    assert _cancel(tok).json() == {"deleted": True}
    assert _login(u, PW).status_code == 401


# Guest -> upgrade -> cancel reverts
def test_guest_upgrade_then_cancel_reverts():
    u, tok = _register("guest", "up")
    r = requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": "leader"}, headers=_h(tok), timeout=20)
    assert r.status_code == 200, r.text
    assert r.json()["pending_payment"] is True and r.json()["tier"] == "full"
    r = _cancel(tok)
    assert r.status_code == 200 and r.json() == {"reverted": True}
    me = _me(tok).json()
    assert me["tier"] == "guest" and me["pending_payment"] is False and me["access_request"] == "none"
    assert _login(u, PW).status_code == 200
    # second cancel -> 403; can upgrade again
    assert _cancel(tok).status_code == 403
    r = requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": "member"}, headers=_h(tok), timeout=20)
    assert r.status_code == 200 and r.json()["pending_payment"] is True


def test_guest_upgrade_promo_not_pending():
    _, tok = _register("guest", "upp")
    r = requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": "leader", "promo": "KrummBoys"}, headers=_h(tok), timeout=20)
    assert r.status_code == 200, r.text
    assert r.json()["pending_payment"] is False and r.json()["fee_exempt"] is True
    assert _cancel(tok).status_code == 403


# /auth/paid clears the flag; cancel no longer possible
def test_paid_clears_pending():
    u, tok = _register("leader", "paid")
    r = requests.post(f"{BASE_URL}/api/auth/paid", headers=_h(tok), timeout=20)
    assert r.status_code == 200 and r.json() == {"ok": True}
    me = _me(tok).json()
    assert me["pending_payment"] is False and me["tier"] == "full"
    assert _cancel(tok).status_code == 403
    assert _login(u, PW).status_code == 200


def test_paid_unauthenticated_401():
    assert requests.post(f"{BASE_URL}/api/auth/paid", timeout=20).status_code == 401


def test_login_returns_pending_flag():
    u, _ = _register("leader", "lg")
    r = _login(u, PW)
    assert r.status_code == 200 and r.json().get("pending_payment") is True
