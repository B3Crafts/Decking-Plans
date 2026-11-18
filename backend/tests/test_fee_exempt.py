# Monthly fee: fee_exempt flag on login/register/me/upgrade (admin + promo-code accounts exempt)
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


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _login(u, p):
    return requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": p}, timeout=20)


def _register(access, tag, **kw):
    username = f"test_fee_{tag}_{uuid.uuid4().hex[:6]}"
    body = {"name": "TEST_Fee", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": "secret123", "access": access}
    body.update(kw)
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    if r.status_code == 200:
        CREATED.append(r.json()["username"])
    return r


def _me(tok):
    return requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20)


@pytest.fixture(scope="module")
def admin_tok():
    r = _login(**ADMIN) if False else _login(ADMIN["username"], ADMIN["password"])
    assert r.status_code == 200
    return r.json()["access_token"]


@pytest.fixture(scope="module", autouse=True)
def cleanup(admin_tok):
    yield
    for u in CREATED:
        requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(admin_tok), timeout=20)


class TestAdmin:
    def test_admin_login_exempt(self):
        d = _login(ADMIN["username"], ADMIN["password"]).json()
        assert d["fee_exempt"] is True and d["role"] == "admin"

    def test_admin_me_exempt(self, admin_tok):
        d = _me(admin_tok).json()
        assert d["fee_exempt"] is True and d["tier"] == "full"


class TestLeaderNoPromo:
    # Sign-up as Leader/Member -> approved/full immediately (no admin step), still owes the fee
    def test_register_approved_not_exempt(self, admin_tok):
        r = _register("leader", "ld")
        assert r.status_code == 200
        d = r.json()
        assert d["fee_exempt"] is False and d["access_request"] == "approved" and d["tier"] == "full" and d["level"] == "leader"
        me = _me(d["access_token"]).json()
        assert me["tier"] == "full" and me["access_request"] == "approved" and me["fee_exempt"] is False
        reqs = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_tok), timeout=20).json()
        assert all(x["username"] != d["username"] for x in reqs)
        lg = _login(d["username"], "secret123").json()
        assert lg["fee_exempt"] is False and lg["tier"] == "full"

    def test_member_approved_not_exempt(self, admin_tok):
        d = _register("member", "mb").json()
        assert d["access_request"] == "approved"
        me = _me(d["access_token"]).json()
        assert me["tier"] == "full" and me["level"] == "member" and me["fee_exempt"] is False

    def test_admin_grant_not_exempt(self, admin_tok):
        d = _register("guest", "gr").json()
        g = requests.post(f"{BASE_URL}/api/admin/users/{d['username']}/grant", headers=_h(admin_tok), timeout=20)
        assert g.status_code == 200
        me = _me(d["access_token"]).json()
        assert me["tier"] == "full" and me["fee_exempt"] is False


class TestPromo:
    def test_signup_promo_exempt(self):
        r = _register("leader", "pr", promo="KrummBoys")
        assert r.status_code == 200
        d = r.json()
        assert d["fee_exempt"] is True and d["tier"] == "full"
        assert _me(d["access_token"]).json()["fee_exempt"] is True
        assert _login(d["username"], "secret123").json()["fee_exempt"] is True

    def test_signup_promo_lowercase_exempt(self):
        d = _register("member", "pl", promo="krummboys").json()
        assert d["fee_exempt"] is True and d["tier"] == "full"

    def test_upgrade_promo_exempt(self):
        d = _register("guest", "ug").json()
        assert d["fee_exempt"] is False
        u = requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": "leader", "promo": "KrummBoys"}, headers=_h(d["access_token"]), timeout=20)
        assert u.status_code == 200
        assert u.json()["fee_exempt"] is True and u.json()["tier"] == "full"
        assert _me(d["access_token"]).json()["fee_exempt"] is True

    def test_upgrade_no_promo_not_exempt(self):
        d = _register("guest", "un").json()
        u = requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": "member", "promo": ""}, headers=_h(d["access_token"]), timeout=20)
        assert u.status_code == 200
        assert u.json()["fee_exempt"] is False and u.json()["access_request"] == "approved" and u.json()["tier"] == "full"


class TestGuest:
    def test_guest_not_exempt(self):
        d = _register("guest", "gs").json()
        assert d["fee_exempt"] is False and d["tier"] == "guest"
        assert _me(d["access_token"]).json()["fee_exempt"] is False
