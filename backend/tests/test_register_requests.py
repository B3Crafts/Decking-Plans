# Self sign-up + admin full-access request (approve/deny) API tests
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
    return f"test_{tag}_{uuid.uuid4().hex[:6]}"


def _register(username, access="full", **kw):
    body = {"name": "TEST_User", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": "secret123", "access": access}
    body.update(kw)
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    if r.status_code == 200:
        CREATED.append(r.json()["username"])
    return r


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    if CREATED:
        c = MongoClient(_env("MONGO_URL"))
        c[_env("DB_NAME")].users.delete_many({"username": {"$in": CREATED}})


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20)
    if r.status_code != 200:
        pytest.skip("admin login failed")
    return r.json()["access_token"]


# Register
class TestRegister:
    def test_register_full_pending(self):
        u = _uname("full")
        r = _register(u, "full")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["tier"] == "guest" and d["access_request"] == "pending" and d["role"] == "user"
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(d["access_token"]), timeout=20).json()
        assert me["username"] == u and me["access_request"] == "pending" and me["tier"] == "guest"

    def test_register_guest_none(self):
        u = _uname("guest")
        r = _register(u, "guest")
        assert r.status_code == 200
        assert r.json()["access_request"] == "none" and r.json()["tier"] == "guest"

    def test_register_uppercase_normalized_and_login(self):
        u = _uname("case")
        r = _register(u.upper(), "guest")
        assert r.status_code == 200
        assert r.json()["username"] == u
        lr = requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": "secret123"}, timeout=20)
        assert lr.status_code == 200

    def test_duplicate_409(self):
        u = _uname("dup")
        assert _register(u).status_code == 200
        assert _register(u).status_code == 409
        assert _register(u.upper()).status_code == 409

    def test_bad_email_422(self):
        assert _register(_uname("bad"), email="nope").status_code == 422

    def test_short_password_422(self):
        assert _register(_uname("pw"), password="123").status_code == 422

    def test_bad_access_422(self):
        assert _register(_uname("acc"), access="admin").status_code == 422

    def test_bad_username_422(self):
        assert _register("te st!", ).status_code == 422

    def test_missing_name_422(self):
        assert _register(_uname("nm"), name="").status_code == 422


# Admin requests listing / auth
class TestAdminRequests:
    def test_no_token_401(self):
        assert requests.get(f"{BASE_URL}/api/admin/requests", timeout=20).status_code == 401

    def test_normal_user_403(self):
        tok = _register(_uname("norm")).json()["access_token"]
        assert requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(tok), timeout=20).status_code == 403
        r = requests.post(f"{BASE_URL}/api/admin/requests/bbengtson/approve", headers=_h(tok), timeout=20)
        assert r.status_code == 403

    def test_lists_pending_only(self, admin_token):
        pu, gu = _uname("lp"), _uname("lg")
        _register(pu, "full"); _register(gu, "guest")
        r = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200
        names = {x["username"]: x for x in r.json()}
        assert pu in names and gu not in names
        assert names[pu]["email"] == f"{pu}@example.com" and names[pu]["business"] == "TEST_Biz"
        assert "_id" not in names[pu] and "password_hash" not in names[pu]

    def test_approve(self, admin_token):
        u = _uname("ap")
        tok = _register(u).json()["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/requests/{u}/approve", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200 and r.json()["tier"] == "full"
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20).json()
        assert me["tier"] == "full" and me["access_request"] == "approved"
        lst = requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_token), timeout=20).json()
        assert u not in [x["username"] for x in lst]
        # second decision → 404
        r2 = requests.post(f"{BASE_URL}/api/admin/requests/{u}/deny", headers=_h(admin_token), timeout=20)
        assert r2.status_code == 404

    def test_deny(self, admin_token):
        u = _uname("dn")
        tok = _register(u).json()["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/requests/{u}/deny", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200 and r.json()["access_request"] == "denied"
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20).json()
        assert me["tier"] == "guest" and me["access_request"] == "denied"

    def test_unknown_user_404(self, admin_token):
        r = requests.post(f"{BASE_URL}/api/admin/requests/nouser_{uuid.uuid4().hex[:6]}/approve", headers=_h(admin_token), timeout=20)
        assert r.status_code == 404

    def test_unknown_action_404(self, admin_token):
        u = _uname("ua")
        _register(u)
        r = requests.post(f"{BASE_URL}/api/admin/requests/{u}/promote", headers=_h(admin_token), timeout=20)
        assert r.status_code == 404

    def test_admin_still_full(self, admin_token):
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(admin_token), timeout=20).json()
        assert me["role"] == "admin" and me["tier"] == "full"
