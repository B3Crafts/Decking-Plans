# Admin DELETE /api/admin/users/{username} (soft delete) tests
import os
import uuid
import pytest
import requests
from pymongo import MongoClient


def _env(path, key):
    with open(path) as f:
        for line in f:
            if line.startswith(f"{key}="):
                return line.split("=", 1)[1].strip().strip('"')


BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or _env("/app/frontend/.env", "EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
ADMIN = {"username": "bbengtson", "password": "Krummdeck"}
CREATED = []
_mc = MongoClient(_env("/app/backend/.env", "MONGO_URL"))
DB = _mc[_env("/app/backend/.env", "DB_NAME")]


def _uname(tag):
    return f"test_{tag}_{uuid.uuid4().hex[:6]}"


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _register(username, access="full", password="secret123"):
    body = {"name": "TEST_User", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": password, "access": access}
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    if r.status_code == 200 and username not in CREATED:
        CREATED.append(username)
    return r


def _delete(username, tok):
    return requests.delete(f"{BASE_URL}/api/admin/users/{username}", headers=_h(tok), timeout=20)


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    if CREATED:
        DB.users.delete_many({"$or": [{"username": {"$in": CREATED}}, {"deleted_username": {"$in": CREATED}}]})


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20)
    if r.status_code != 200:
        pytest.skip("admin login failed")
    return r.json()["access_token"]


# Auth guards
class TestDeleteGuards:
    def test_no_token_401(self):
        assert requests.delete(f"{BASE_URL}/api/admin/users/someone", timeout=20).status_code == 401

    def test_non_admin_403(self):
        u = _uname("dna")
        tok = _register(u, access="guest").json()["access_token"]
        r = _delete(ADMIN["username"], tok)
        assert r.status_code == 403
        # non-admin cannot delete another user either
        v = _uname("dnb")
        _register(v, access="guest")
        assert _delete(v, tok).status_code == 403
        assert DB.users.find_one({"username": v}) is not None

    def test_unknown_404(self, admin_token):
        assert _delete(f"nouser_{uuid.uuid4().hex[:6]}", admin_token).status_code == 404

    def test_admin_target_404(self, admin_token):
        assert _delete(ADMIN["username"], admin_token).status_code == 404
        assert _delete(ADMIN["username"].upper(), admin_token).status_code == 404
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(admin_token), timeout=20)
        assert me.status_code == 200 and me.json()["role"] == "admin"


# Soft delete behaviour
class TestSoftDelete:
    def test_full_flow(self, admin_token):
        u = _uname("del")
        reg = _register(u, access="full")
        assert reg.status_code == 200
        tok = reg.json()["access_token"]
        users = [x["username"] for x in requests.get(f"{BASE_URL}/api/admin/users", headers=_h(admin_token), timeout=20).json()]
        assert u in users  # no approval queue anymore; the account is listed in all users
        # case-insensitive delete
        r = _delete(u.upper(), admin_token)
        assert r.status_code == 200, r.text
        assert r.json() == {"username": u, "deleted": True}
        # record kept, renamed
        assert DB.users.find_one({"username": u}) is None
        rec = DB.users.find_one({"deleted_username": u})
        assert rec is not None
        assert rec["deleted"] is True and rec["disabled"] is True
        assert rec["username"].startswith(f"{u}#deleted-")
        assert rec["email"] == f"{u}@example.com"
        # hidden from lists
        users = [x["username"] for x in requests.get(f"{BASE_URL}/api/admin/users", headers=_h(admin_token), timeout=20).json()]
        assert u not in users and not any(x.startswith(u) for x in users)
        reqs = [x["username"] for x in requests.get(f"{BASE_URL}/api/admin/requests", headers=_h(admin_token), timeout=20).json()]
        assert u not in reqs and not any(x.startswith(u) for x in reqs)
        # login 401, old token 401
        lr = requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": "secret123"}, timeout=20)
        assert lr.status_code == 401
        assert requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20).status_code == 401
        # login with the renamed username also blocked
        lr2 = requests.post(f"{BASE_URL}/api/auth/login", data={"username": rec["username"], "password": "secret123"}, timeout=20)
        assert lr2.status_code == 401
        # second delete 404
        assert _delete(u, admin_token).status_code == 404
        # grant/revoke 404
        assert requests.post(f"{BASE_URL}/api/admin/users/{u}/grant", headers=_h(admin_token), timeout=20).status_code == 404
        assert requests.post(f"{BASE_URL}/api/admin/users/{u}/revoke", headers=_h(admin_token), timeout=20).status_code == 404
        # approve 404 (access_request reset to none)
        assert requests.post(f"{BASE_URL}/api/admin/requests/{u}/approve", headers=_h(admin_token), timeout=20).status_code == 404

    def test_reregister_same_username(self, admin_token):
        u = _uname("rr")
        assert _register(u, access="guest").status_code == 200
        assert _delete(u, admin_token).status_code == 200
        r2 = _register(u, access="guest", password="newpass456")
        assert r2.status_code == 200, r2.text
        tok2 = r2.json()["access_token"]
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok2), timeout=20)
        assert me.status_code == 200 and me.json()["username"] == u
        users = [x["username"] for x in requests.get(f"{BASE_URL}/api/admin/users", headers=_h(admin_token), timeout=20).json()]
        assert users.count(u) == 1
        # old password must not work for the new account
        assert requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": "secret123"}, timeout=20).status_code == 401
        assert requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": "newpass456"}, timeout=20).status_code == 200

    def test_old_token_after_reregister(self, admin_token):
        # Security: a deleted user's token must NOT become valid for a new account that reuses the username
        u = _uname("tok")
        old_tok = _register(u, access="guest").json()["access_token"]
        assert _delete(u, admin_token).status_code == 200
        assert _register(u, access="guest", password="other789").status_code == 200
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(old_tok), timeout=20)
        assert r.status_code == 401, f"old deleted-user token resolves to new account: {r.status_code} {r.text}"
