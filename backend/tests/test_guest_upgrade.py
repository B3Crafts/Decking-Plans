# Guest upgrade: POST /api/auth/upgrade {level, promo} -> instant full/approved (pays via app) or fee-exempt via promo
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
    # No admin approval anymore: upgrade without promo -> full/approved right away (app then asks them to pay)
    def test_no_promo_instant_approved_not_exempt(self, admin_tok):
        u, tok = _guest("pend")
        r = _upgrade(tok, "member")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["level"] == "member"
        assert d["fee_exempt"] is False and d["notice"] == ""
        me = _me(tok)
        assert me["access_request"] == "approved" and me["tier"] == "full" and me["fee_exempt"] is False
        reqs = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_tok), timeout=20).json()
        assert all(x["username"] != u for x in reqs)
        # already full -> 409, level unchanged
        assert _upgrade(tok, "leader").status_code == 409
        assert _upgrade(tok, "leader", "KrummBoys").status_code == 409
        assert _me(tok)["level"] == "member"

    def test_leader_level_not_in_queue(self, admin_tok):
        u, tok = _guest("ldr")
        r = _upgrade(tok, "leader")
        assert r.status_code == 200 and r.json()["level"] == "leader" and r.json()["tier"] == "full"
        reqs = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_tok), timeout=20).json()
        assert all(x["username"] != u for x in reqs)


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

    def test_approve_deny_endpoints_no_pending_404(self, admin_tok):
        # Upgraded users never sit in the queue, so approve/deny find nothing
        u, tok = _guest("deny")
        assert _upgrade(tok, "leader").status_code == 200
        for d in ("approve", "deny"):
            assert requests.post(f"{BASE_URL}/api/admin/requests/{u}/{d}", headers=_h(admin_tok), timeout=20).status_code == 404
        me = _me(tok)
        assert me["access_request"] == "approved" and me["tier"] == "full"

    def test_signup_leader_already_full_409(self, admin_tok):
        r = _register("leader", "sl")
        assert r.status_code == 200 and r.json()["access_request"] == "approved" and r.json()["tier"] == "full"
        assert r.json()["fee_exempt"] is False
        assert _upgrade(r.json()["access_token"], "leader", "KrummBoys").status_code == 409

    def test_upgraded_then_revoked_drops_access(self, admin_tok):
        u, tok = _guest("uprv")
        assert _upgrade(tok, "leader").status_code == 200
        rv = requests.post(f"{BASE_URL}/api/admin/users/{u}/revoke", headers=_h(admin_tok), timeout=20)
        assert rv.status_code == 200
        me = _me(tok)
        assert me["tier"] == "guest" and me["access_request"] == "revoked"
        assert _upgrade(tok, "leader").status_code == 403


class TestSignupRegression:
    def test_guest_signup_with_promo_rejected(self, admin_tok):
        r = _register("guest", "gp", promo="KrummBoys")
        assert r.status_code == 400

    def test_leader_signup_with_promo_full(self, admin_tok):
        r = _register("leader", "lp", promo="KrummBoys")
        assert r.status_code == 200
        d = r.json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["level"] == "leader"
