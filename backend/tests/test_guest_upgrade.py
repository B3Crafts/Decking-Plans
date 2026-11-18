# Guest upgrade: POST /api/auth/upgrade {level, promo} -> pending request or instant full access via promo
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
CREATED = []
CREATED_PROMOS = []


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _register(access="guest", tag="g", **kw):
    username = f"test_upg_{tag}_{uuid.uuid4().hex[:6]}"
    body = {"name": "TEST_Upgrade", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": "secret123", "access": access}
    body.update(kw)
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    if r.status_code == 200:
        CREATED.append(r.json()["username"])
    return r


def _guest(tag="g"):
    r = _register("guest", tag)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["tier"] == "guest" and d["access_request"] == "none"
    return d["username"], d["access_token"]


def _upgrade(tok, level="leader", promo=""):
    return requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": level, "promo": promo}, headers=_h(tok), timeout=20)


def _me(tok):
    r = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20)
    assert r.status_code == 200
    return r.json()


@pytest.fixture(scope="module")
def admin_tok():
    r = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20)
    assert r.status_code == 200
    tok = r.json()["access_token"]
    yield tok
    for u in CREATED:
        requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(tok), timeout=20)
    for c in CREATED_PROMOS:
        requests.post(f"{BASE_URL}/api/admin/promos/{c}/off", headers=_h(tok), timeout=20)


def _promo(admin_tok, code):
    r = requests.get(f"{BASE_URL}/api/admin/promos", headers=_h(admin_tok), timeout=20)
    assert r.status_code == 200
    return next(p for p in r.json() if p["code"].lower() == code.lower())


class TestUpgradeAuth:
    def test_no_token_401(self):
        r = requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": "leader"}, timeout=20)
        assert r.status_code == 401

    def test_bad_level_422(self, admin_tok):
        _, tok = _guest("lvl")
        assert _upgrade(tok, level="boss").status_code == 422
        assert _me(tok)["access_request"] == "none"


class TestUpgradeNoPromo:
    def test_pending_then_admin_approve(self, admin_tok):
        u, tok = _guest("pend")
        r = _upgrade(tok, "member")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["tier"] == "guest" and d["access_request"] == "pending" and d["level"] == "member"
        me = _me(tok)
        assert me["access_request"] == "pending" and me["tier"] == "guest"
        reqs = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_tok), timeout=20).json()
        row = next((x for x in reqs if x["username"] == u), None)
        assert row is not None and row["level"] == "member"
        # pending -> 409
        r2 = _upgrade(tok, "leader")
        assert r2.status_code == 409
        assert _me(tok)["level"] == "member"
        a = requests.post(f"{BASE_URL}/api/admin/requests/{u}/approve", headers=_h(admin_tok), timeout=20)
        assert a.status_code == 200
        me = _me(tok)
        assert me["tier"] == "full" and me["access_request"] == "approved" and me["notice"] == "granted"
        # full -> 409
        assert _upgrade(tok, "leader").status_code == 409

    def test_leader_level_in_queue(self, admin_tok):
        u, tok = _guest("ldr")
        r = _upgrade(tok, "leader")
        assert r.status_code == 200 and r.json()["level"] == "leader"
        reqs = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_tok), timeout=20).json()
        assert next(x for x in reqs if x["username"] == u)["level"] == "leader"


class TestUpgradePromo:
    def test_valid_promo_instant_full(self, admin_tok):
        before = _promo(admin_tok, "KrummBoys")
        assert before["active"] is True
        u, tok = _guest("promo")
        r = _upgrade(tok, "leader", "  krummboys ")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["notice"] == "granted" and d["level"] == "leader"
        after = _promo(admin_tok, "KrummBoys")
        assert after["uses"] == before["uses"] + 1
        assert after["recent"][0] == u or u in after["recent"]
        reqs = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_tok), timeout=20).json()
        assert all(x["username"] != u for x in reqs)

    def test_invalid_promo_400_unchanged(self, admin_tok):
        _, tok = _guest("bad")
        r = _upgrade(tok, "leader", "NOPE_CODE_X")
        assert r.status_code == 400
        assert r.json()["detail"] == "That promo code isn't valid"
        me = _me(tok)
        assert me["tier"] == "guest" and me["access_request"] == "none" and me.get("level", "") == ""

    def test_inactive_promo_rejected(self, admin_tok):
        code = f"TEST_UPG{uuid.uuid4().hex[:6]}"
        c = requests.post(f"{BASE_URL}/api/admin/promos", json={"code": code}, headers=_h(admin_tok), timeout=20)
        assert c.status_code == 200, c.text
        CREATED_PROMOS.append(code)
        off = requests.post(f"{BASE_URL}/api/admin/promos/{code}/off", headers=_h(admin_tok), timeout=20)
        assert off.status_code == 200 and off.json()["active"] is False
        _, tok = _guest("inact")
        r = _upgrade(tok, "member", code)
        assert r.status_code == 400
        assert _me(tok)["access_request"] == "none"
        # new active code works
        on = requests.post(f"{BASE_URL}/api/admin/promos/{code}/on", headers=_h(admin_tok), timeout=20)
        assert on.status_code == 200
        r2 = _upgrade(tok, "member", code)
        assert r2.status_code == 200 and r2.json()["tier"] == "full"
        assert _promo(admin_tok, code)["uses"] == 1

    def test_too_long_promo_422(self, admin_tok):
        _, tok = _guest("long")
        assert _upgrade(tok, "leader", "x" * 41).status_code == 422


class TestUpgradeStates:
    def test_admin_409(self, admin_tok):
        assert _upgrade(admin_tok, "leader").status_code == 409

    def test_revoked_403(self, admin_tok):
        u, tok = _guest("rev")
        rv = requests.post(f"{BASE_URL}/api/admin/users/{u}/revoke", headers=_h(admin_tok), timeout=20)
        assert rv.status_code == 200
        r = _upgrade(tok, "leader")
        assert r.status_code == 403
        # also with valid promo
        assert _upgrade(tok, "leader", "KrummBoys").status_code == 403
        assert _me(tok)["access_request"] == "revoked"

    def test_denied_can_request_again(self, admin_tok):
        u, tok = _guest("deny")
        assert _upgrade(tok, "leader").status_code == 200
        dn = requests.post(f"{BASE_URL}/api/admin/requests/{u}/deny", headers=_h(admin_tok), timeout=20)
        assert dn.status_code == 200
        assert _me(tok)["access_request"] == "denied"
        r = _upgrade(tok, "member")
        assert r.status_code == 200 and r.json()["access_request"] == "pending" and r.json()["level"] == "member"

    def test_pending_signup_leader_409(self, admin_tok):
        r = _register("leader", "sl")
        assert r.status_code == 200 and r.json()["access_request"] == "pending"
        assert _upgrade(r.json()["access_token"], "leader", "KrummBoys").status_code == 409


class TestSignupRegression:
    def test_guest_signup_with_promo_rejected(self, admin_tok):
        r = _register("guest", "gp", promo="KrummBoys")
        assert r.status_code == 400

    def test_leader_signup_with_promo_full(self, admin_tok):
        r = _register("leader", "lp", promo="KrummBoys")
        assert r.status_code == 200
        d = r.json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["level"] == "leader"
