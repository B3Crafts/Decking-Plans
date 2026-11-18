# Promo code sign-up (PROMO_CODES in backend/.env) -> full access without admin approval
import os
import uuid
import pytest
import requests
from pymongo import MongoClient


def _base():
    url = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")
    if not url:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    url = line.split("=", 1)[1].strip().strip('"')
    return url.rstrip("/")


def _env(key):
    with open("/app/backend/.env") as f:
        for line in f:
            if line.startswith(f"{key}="):
                return line.split("=", 1)[1].strip().strip('"')


BASE_URL = _base()
ADMIN = {"username": "bbengtson", "password": "Krummdeck"}
CREATED = []


def _uname(tag):
    return f"test_promo_{tag}_{uuid.uuid4().hex[:6]}"


def _register(username, access="leader", **kw):
    body = {"name": "TEST_Promo", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": "secret123", "access": access}
    body.update(kw)
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    if r.status_code == 200:
        CREATED.append(r.json()["username"])
    return r


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _db():
    return MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    if CREATED:
        _db().users.delete_many({"username": {"$in": CREATED}})


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20)
    if r.status_code != 200:
        pytest.skip("admin login failed")
    return r.json()["access_token"]


def _pending(admin_token):
    r = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_token), timeout=20)
    assert r.status_code == 200
    return {x["username"] for x in r.json()}


class TestPromoValid:
    def test_leader_promo_full(self, admin_token):
        u = _uname("lead")
        r = _register(u, "leader", promo="KrummBoys")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["level"] == "leader"
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(d["access_token"]), timeout=20).json()
        assert me["tier"] == "full" and me["level"] == "leader" and me["notice"] == ""
        assert u not in _pending(admin_token)
        # full-access endpoints work immediately
        assert requests.get(f"{BASE_URL}/api/builds", headers=_h(d["access_token"]), timeout=20).status_code == 200
        t = requests.get(f"{BASE_URL}/api/team", headers=_h(d["access_token"]), timeout=20)
        assert t.status_code == 200 and t.json()["level"] == "leader"
        # login again returns full
        lg = requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": "secret123"}, timeout=20).json()
        assert lg["tier"] == "full"
        # admin users list shows full
        users = requests.get(f"{BASE_URL}/api/admin/users", headers=_h(admin_token), timeout=20).json()
        row = next(x for x in users if x["username"] == u)
        assert row["tier"] == "full" and row["level"] == "leader"

    def test_member_promo_case_insensitive_and_invitable(self, admin_token):
        lead = _register(_uname("ldr"), "leader", promo="  KRUMMBOYS ").json()
        assert lead["tier"] == "full"
        m = _uname("mem")
        r = _register(m, "member", promo="krummboys")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["tier"] == "full" and d["level"] == "member" and d["access_request"] == "approved"
        assert m not in _pending(admin_token)
        inv = requests.post(f"{BASE_URL}/api/team/invite", json={"username": m}, headers=_h(lead["access_token"]), timeout=20)
        assert inv.status_code == 200, inv.text
        acc = requests.post(f"{BASE_URL}/api/team/accept", headers=_h(d["access_token"]), timeout=20)
        assert acc.status_code == 200 and acc.json()["team"] == lead["username"]

    def test_guest_promo_rejected(self, admin_token):
        u = _uname("gst")
        r = _register(u, "guest", promo="KrummBoys")
        assert r.status_code == 400 and "Leader or Member" in r.json()["detail"]

    def test_legacy_full_alias_promo(self):
        d = _register(_uname("full"), "full", promo="KrummBoys").json()
        assert d["tier"] == "full" and d["level"] == "leader"


class TestPromoInvalid:
    def test_wrong_promo_rejected_no_account(self):
        u = _uname("bad")
        r = _register(u, "leader", promo="WRONG")
        assert r.status_code == 400
        assert r.json()["detail"] == "That promo code isn't valid"
        assert _db().users.find_one({"username": u}) is None

    def test_promo_too_long_422(self):
        r = _register(_uname("long"), "leader", promo="x" * 41)
        assert r.status_code == 422

    def test_whitespace_promo_is_empty(self, admin_token):
        u = _uname("ws")
        d = _register(u, "leader", promo="   ").json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["fee_exempt"] is False


# No promo: Leaders/Members approved immediately (pay in-app), never in the admin queue
class TestNoPromoUnchanged:
    def test_leader_approved(self, admin_token):
        u = _uname("nlead")
        d = _register(u, "leader").json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["level"] == "leader" and d["fee_exempt"] is False
        assert u not in _pending(admin_token)

    def test_member_approved(self, admin_token):
        u = _uname("nmem")
        d = _register(u, "member", promo="").json()
        assert d["tier"] == "full" and d["access_request"] == "approved" and d["level"] == "member" and d["fee_exempt"] is False
        assert u not in _pending(admin_token)

    def test_guest_stays_guest(self, admin_token):
        u = _uname("ngst")
        d = _register(u, "guest").json()
        assert d["tier"] == "guest" and d["access_request"] == "none" and d["level"] == ""
        assert u not in _pending(admin_token)
