# Self-service account deletion: POST /api/auth/delete-account (App Store 5.1.1(v))
import os
import uuid

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/frontend/.env")
load_dotenv("/app/backend/.env")
BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
DB = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
ADMIN = {"username": "bbengtson", "password": "Krummdeck"}
CREATED = []
BUILD_IDS = []


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def register(tag, access="guest", password="secret123", username=None):
    u = username or f"test_{tag}_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/auth/register", json={"name": "TEST_Name", "email": f"{u}@example.com", "business": "TEST_Biz",
                                                     "username": u, "password": password, "access": access}, timeout=20)
    assert r.status_code == 200, r.text
    if u not in CREATED:
        CREATED.append(u)
    return u, r.json()["access_token"]


def delete_me(tok, password):
    return requests.post(f"{API}/auth/delete-account", json={"password": password}, headers=H(tok), timeout=20)


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    if BUILD_IDS:
        DB.builds.delete_many({"id": {"$in": BUILD_IDS}})
    if CREATED:
        DB.users.delete_many({"$or": [{"username": {"$in": CREATED}}, {"deleted_username": {"$in": CREATED}}, *[{"username": {"$regex": f"^{c}#deleted-"}} for c in CREATED]]})


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{API}/auth/login", data=ADMIN, timeout=20)
    if r.status_code != 200:
        pytest.skip("admin login failed")
    return r.json()["access_token"]


# Guards
class TestGuards:
    def test_no_token_401(self):
        assert requests.post(f"{API}/auth/delete-account", json={"password": "x"}, timeout=20).status_code == 401

    def test_wrong_password_403_not_401(self):
        u, tok = register("dwp")
        r = delete_me(tok, "wrongpass")
        assert r.status_code == 403, r.text
        assert r.json()["detail"] == "Wrong password"
        # still signed in / account intact
        assert requests.get(f"{API}/auth/me", headers=H(tok), timeout=20).status_code == 200
        assert DB.users.find_one({"username": u, "deleted": {"$ne": True}}) is not None

    def test_empty_password_422(self):
        _, tok = register("dep")
        assert delete_me(tok, "").status_code == 422

    def test_admin_403(self, admin_token):
        r = delete_me(admin_token, ADMIN["password"])
        assert r.status_code == 403
        assert "admin" in r.json()["detail"].lower()
        assert requests.get(f"{API}/auth/me", headers=H(admin_token), timeout=20).status_code == 200


# Full self-delete flow
class TestSelfDelete:
    def test_guest_delete_flow(self):
        u, tok = register("dself", password="mypass123")
        r = delete_me(tok, "mypass123")
        assert r.status_code == 200, r.text
        assert r.json() == {"deleted": True}
        assert requests.post(f"{API}/auth/login", data={"username": u, "password": "mypass123"}, timeout=20).status_code == 401
        assert requests.get(f"{API}/auth/me", headers=H(tok), timeout=20).status_code == 401
        rec = DB.users.find_one({"username": {"$regex": f"^{u}#deleted-"}})
        assert rec and rec["deleted"] is True and rec["disabled"] is True
        assert rec["username"].startswith(f"{u}#deleted-")
        for f in ("name", "email", "business", "password_hash"):
            assert rec[f] == "", f"{f} not scrubbed: {rec[f]!r}"
        assert rec["deleted_by"] == "self"
        # second call with old token -> 401
        assert delete_me(tok, "mypass123").status_code == 401

    def test_builds_scrubbed_and_username_reusable(self, admin_token):
        u, tok = register("dlead", access="leader")
        r = requests.post(f"{API}/builds", json={"customer": "TEST_Customer", "summary": "s", "params": {"w": "10"}}, headers=H(tok), timeout=20)
        assert r.status_code == 200, r.text
        bid = r.json()["id"]
        BUILD_IDS.append(bid)
        assert delete_me(tok, "secret123").status_code == 200
        b = DB.builds.find_one({"id": bid})
        assert b["customer"] == "" and b["deleted"] is True and b["owner"].startswith(f"{u}#deleted-")
        # new person registers the same username: must not see old builds
        _, tok2 = register("x", access="leader", password="newpw456", username=u)
        me = requests.get(f"{API}/auth/me", headers=H(tok2), timeout=20).json()
        assert me["username"] == u
        builds = requests.get(f"{API}/builds", headers=H(tok2), timeout=20).json()
        assert all(x["id"] != bid for x in builds)
        # old token still rejected after re-register
        assert requests.get(f"{API}/auth/me", headers=H(tok), timeout=20).status_code == 401
        assert requests.post(f"{API}/auth/login", data={"username": u, "password": "secret123"}, timeout=20).status_code == 401


# Team links cleared
class TestTeamLinks:
    def _team(self):
        lu, ltok = register("tl", access="leader")
        mu, mtok = register("tm", access="member")
        assert requests.post(f"{API}/team/invite", json={"username": mu}, headers=H(ltok), timeout=20).status_code == 200
        r = requests.post(f"{API}/team/accept", headers=H(mtok), timeout=20)
        assert r.status_code == 200 and r.json()["team"] == lu
        return lu, ltok, mu, mtok

    def test_leader_delete_releases_members(self):
        lu, ltok, mu, mtok = self._team()
        assert delete_me(ltok, "secret123").status_code == 200
        me = requests.get(f"{API}/auth/me", headers=H(mtok), timeout=20).json()
        assert me["team"] == ""
        t = requests.get(f"{API}/team", headers=H(mtok), timeout=20).json()
        assert not t.get("leader")

    def test_member_delete_leaves_team(self):
        lu, ltok, mu, mtok = self._team()
        r = requests.post(f"{API}/builds", json={"customer": "TEST_MemberCust", "summary": "", "params": {}}, headers=H(mtok), timeout=20)
        assert r.status_code == 200
        bid = r.json()["id"]
        BUILD_IDS.append(bid)
        assert any(b["id"] == bid for b in requests.get(f"{API}/builds", headers=H(ltok), timeout=20).json())
        assert delete_me(mtok, "secret123").status_code == 200
        t = requests.get(f"{API}/team", headers=H(ltok), timeout=20).json()
        assert all(m["username"] != mu for m in t["members"])
        assert all(b["id"] != bid for b in requests.get(f"{API}/builds", headers=H(ltok), timeout=20).json())

    def test_pending_invite_cleared_when_leader_deletes(self):
        lu, ltok = register("tli", access="leader")
        mu, mtok = register("tmi", access="member")
        assert requests.post(f"{API}/team/invite", json={"username": mu}, headers=H(ltok), timeout=20).status_code == 200
        assert delete_me(ltok, "secret123").status_code == 200
        assert requests.get(f"{API}/auth/me", headers=H(mtok), timeout=20).json()["invite"] == ""


# Admin delete still works without scrubbing
class TestAdminDeleteRegression:
    def test_admin_delete_keeps_details(self, admin_token):
        u, tok = register("adm")
        r = requests.delete(f"{API}/admin/users/{u}", headers=H(admin_token), timeout=20)
        assert r.status_code == 200 and r.json() == {"username": u, "deleted": True}
        rec = DB.users.find_one({"deleted_username": u})
        assert rec["email"] == f"{u}@example.com" and rec.get("deleted_by") is None and rec["password_hash"]
        assert requests.get(f"{API}/auth/me", headers=H(tok), timeout=20).status_code == 401
