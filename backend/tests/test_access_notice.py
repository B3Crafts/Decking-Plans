# One-time "You now have full access" notice: grant/promo-upgrade set it, ack clears it, revoke clears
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
    assert r.status_code == 200, r.text
    CREATED.append(r.json()["username"])
    return r.json()


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _me(tok):
    r = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


def _login(u):
    r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": "secret123"}, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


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


class TestNotice:
    def test_register_has_empty_notice(self):
        d = _register(_uname("nreg"))
        assert d.get("notice") == ""
        assert _me(d["access_token"])["notice"] == ""

    def test_grant_sets_notice_and_ack_clears(self, admin_token):
        u = _uname("napp")
        tok = _register(u, access="guest")["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/users/{u}/grant", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200
        assert r.json()["notice"] == "granted"
        me = _me(tok)
        assert me["notice"] == "granted" and me["tier"] == "full"
        assert _login(u)["notice"] == "granted"
        a = requests.post(f"{BASE_URL}/api/auth/notice/ack", headers=_h(tok), timeout=20)
        assert a.status_code == 200
        assert a.json()["notice"] == "" and a.json()["tier"] == "full" and a.json()["username"] == u
        assert _me(tok)["notice"] == ""
        assert _login(u)["notice"] == ""
        # idempotent
        assert requests.post(f"{BASE_URL}/api/auth/notice/ack", headers=_h(tok), timeout=20).status_code == 200

    # Leader sign-up without promo: approved right away, no "granted" notice, deny finds nothing
    def test_leader_signup_no_notice_deny_404(self, admin_token):
        u = _uname("nden")
        tok = _register(u)["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/requests/{u}/deny", headers=_h(admin_token), timeout=20)
        assert r.status_code == 404
        me = _me(tok)
        assert me["notice"] == "" and me["access_request"] == "approved" and me["tier"] == "full"

    def test_grant_sets_revoke_clears(self, admin_token):
        u = _uname("ngr")
        tok = _register(u, access="guest")["access_token"]
        r = requests.post(f"{BASE_URL}/api/admin/users/{u}/grant", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200 and r.json()["notice"] == "granted"
        assert _me(tok)["notice"] == "granted"
        r = requests.post(f"{BASE_URL}/api/admin/users/{u}/revoke", headers=_h(admin_token), timeout=20)
        assert r.status_code == 200 and r.json()["notice"] == ""
        me = _me(tok)
        assert me["notice"] == "" and me["tier"] == "guest"

    def test_ack_no_token_401(self):
        assert requests.post(f"{BASE_URL}/api/auth/notice/ack", timeout=20).status_code == 401

    def test_ack_bad_token_401(self):
        assert requests.post(f"{BASE_URL}/api/auth/notice/ack", headers=_h("garbage"), timeout=20).status_code == 401

    def test_admin_notice_empty(self, admin_token):
        assert _me(admin_token)["notice"] == ""
        r = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20)
        assert r.json()["notice"] == ""

    # Re-grant after revoke shows the notice once more; ack then persists across fresh logins
    def test_revoke_then_grant_again_sets_notice(self, admin_token):
        u = _uname("nregr")
        tok = _register(u, access="guest")["access_token"]
        assert requests.post(f"{BASE_URL}/api/admin/users/{u}/grant", headers=_h(admin_token), timeout=20).status_code == 200
        assert requests.post(f"{BASE_URL}/api/auth/notice/ack", headers=_h(tok), timeout=20).json()["notice"] == ""
        assert requests.post(f"{BASE_URL}/api/admin/users/{u}/revoke", headers=_h(admin_token), timeout=20).status_code == 200
        assert _me(tok)["notice"] == ""
        assert requests.post(f"{BASE_URL}/api/admin/users/{u}/grant", headers=_h(admin_token), timeout=20).status_code == 200
        me = _me(tok)
        assert me["notice"] == "granted" and me["tier"] == "full" and me["access_request"] == "approved"
        tok2 = _login(u)["access_token"]
        requests.post(f"{BASE_URL}/api/auth/notice/ack", headers=_h(tok2), timeout=20)
        assert _me(tok)["notice"] == "" and _login(u)["notice"] == ""

    # Leader sign-up is approved with no notice; approve endpoint has nothing pending (404)
    def test_signup_approved_no_notice_approve_404(self, admin_token):
        u = _uname("npend")
        d = _register(u)
        assert d["notice"] == "" and d["access_request"] == "approved" and d["tier"] == "full"
        assert requests.post(f"{BASE_URL}/api/admin/requests/{u}/approve", headers=_h(admin_token), timeout=20).status_code == 404

    # Admin cannot be granted (no notice on admin); non-admin can't approve
    def test_grant_admin_404_and_nonadmin_403(self, admin_token):
        assert requests.post(f"{BASE_URL}/api/admin/users/bbengtson/grant", headers=_h(admin_token), timeout=20).status_code == 404
        u = _uname("nnonad")
        tok = _register(u)["access_token"]
        assert requests.post(f"{BASE_URL}/api/admin/requests/{u}/approve", headers=_h(tok), timeout=20).status_code == 403
        assert _me(tok)["notice"] == ""
