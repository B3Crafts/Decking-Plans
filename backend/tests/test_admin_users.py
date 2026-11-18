# Admin "Manage users" API tests + mixed-case username regression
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


def _register(username, access="full"):
    body = {"name": "TEST_User", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": "secret123", "access": access}
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    if r.status_code == 200:
        CREATED.append(r.json()["username"])
    return r


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _me(tok):
    return requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20).json()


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


# Mixed-case usernames on admin endpoints (approve queue is gone; grant/revoke normalise case)
class TestMixedCaseApprove:
    def test_mixed_case_approve_no_pending_404(self, admin_token):
        u = _uname("mix")
        r = _register(u)
        tok = r.json()["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/requests/{u.upper()}/approve", headers=_h(admin_token), timeout=20)
        assert r.status_code == 404
        me = _me(tok)
        assert me["tier"] == "full" and me["access_request"] == "approved"

    def test_mixed_case_revoke_grant(self, admin_token):
        u = _uname("mixd")
        tok = _register(u).json()["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/users/{u.title()}/revoke", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200 and r.json()["username"] == u and r.json()["access_request"] == "revoked"
        assert _me(tok)["tier"] == "guest"
        r = requests.post(f"{BASE_URL}/api/admin/users/{u.upper()}/grant", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200 and _me(tok)["tier"] == "full"


# GET /api/admin/users
class TestListUsers:
    def test_no_token_401(self):
        assert requests.get(f"{BASE_URL}/api/admin/users", timeout=20).status_code == 401

    def test_non_admin_403(self):
        r = _register(_uname("na"), access="guest")
        tok = r.json()["access_token"]
        assert requests.get(f"{BASE_URL}/api/admin/users", headers=_h(tok), timeout=20).status_code == 403

    def test_list_shape(self, admin_token):
        u = _uname("lst")
        _register(u)
        r = requests.get(f"{BASE_URL}/api/admin/users", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200
        data = r.json()
        names = [x["username"] for x in data]
        assert u in names
        assert ADMIN["username"] not in names
        for x in data:
            assert "_id" not in x and "password_hash" not in x
            assert set(x.keys()) == {"username", "name", "email", "business", "tier", "access_request", "created_at", "level", "team"}
        me = next(x for x in data if x["username"] == u)
        assert me["tier"] == "full" and me["access_request"] == "approved" and me["level"] == "leader"
        assert me["email"] == f"{u}@example.com" and me["business"] == "TEST_Biz"


# POST /api/admin/users/{username}/grant|revoke
class TestManageUser:
    def test_grant_then_revoke(self, admin_token):
        u = _uname("gr")
        tok = _register(u, access="guest").json()["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/users/{u}/grant", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200
        assert r.json() == {"username": u, "tier": "full", "access_request": "approved", "notice": "granted"}
        assert _me(tok)["tier"] == "full"
        r = requests.post(f"{BASE_URL}/api/admin/users/{u.upper()}/revoke", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200
        assert r.json()["tier"] == "guest" and r.json()["access_request"] == "revoked"
        me = _me(tok)
        assert me["tier"] == "guest" and me["access_request"] == "revoked"
        # listing reflects
        lst = requests.get(f"{BASE_URL}/api/admin/users", headers=_h(admin_token), timeout=20).json()
        rec = next(x for x in lst if x["username"] == u)
        assert rec["tier"] == "guest" and rec["access_request"] == "revoked"
        # revoked user login works and gets guest tier
        lr = requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": "secret123"}, timeout=20)
        assert lr.status_code == 200 and lr.json()["tier"] == "guest" and lr.json()["access_request"] == "revoked"

    def test_unknown_action_404(self, admin_token):
        u = _uname("ua")
        _register(u, access="guest")
        assert requests.post(f"{BASE_URL}/api/admin/users/{u}/promote", headers=_h(admin_token), timeout=20).status_code == 404

    def test_unknown_user_404(self, admin_token):
        assert requests.post(f"{BASE_URL}/api/admin/users/nouser_{uuid.uuid4().hex[:6]}/grant", headers=_h(admin_token), timeout=20).status_code == 404

    def test_admin_target_404(self, admin_token):
        r = requests.post(f"{BASE_URL}/api/admin/users/{ADMIN['username']}/revoke", headers=_h(admin_token), timeout=20)
        assert r.status_code == 404
        me = _me(admin_token)
        assert me["role"] == "admin" and me["tier"] == "full"

    def test_manage_non_admin_403(self):
        tok = _register(_uname("nm"), access="guest").json()["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/users/{ADMIN['username']}/revoke", headers=_h(tok), timeout=20)
        assert r.status_code == 403

    def test_manage_no_token_401(self):
        assert requests.post(f"{BASE_URL}/api/admin/users/x/grant", timeout=20).status_code == 401
