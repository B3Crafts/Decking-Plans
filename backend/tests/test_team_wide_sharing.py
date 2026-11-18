# Team-wide build sharing (Leader + all Members see/edit each other's builds; only owner deletes)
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
RUN = uuid.uuid4().hex[:6]
CREATED = []
BUILD_IDS = []


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def register(access, suffix):
    u = f"test_tw{suffix}_{RUN}"
    r = requests.post(f"{API}/auth/register", json={"name": f"TEST_{suffix}", "email": "delivered@resend.dev", "business": "", "username": u, "password": "secret123", "access": access})
    assert r.status_code == 200, r.text
    if u not in CREATED:
        CREATED.append(u)
    return u, r.json()["access_token"]


def ids(tok):
    r = requests.get(f"{API}/builds", headers=H(tok))
    assert r.status_code == 200, r.text
    return {b["id"]: b for b in r.json()}


def mk(tok, name):
    r = requests.post(f"{API}/builds", json={"customer": name, "summary": "s", "params": {"w": "10"}}, headers=H(tok))
    assert r.status_code == 200, r.text
    BUILD_IDS.append(r.json()["id"])
    return r.json()["id"]


def put(tok, bid, name="TEST_edit"):
    return requests.put(f"{API}/builds/{bid}", json={"customer": name, "summary": "e", "params": {"w": "12"}}, headers=H(tok))


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{API}/auth/login", data={"username": "bbengtson", "password": "Krummdeck"})
    assert r.status_code == 200
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def c(admin):
    c = {}
    for key, access in (("L", "leader"), ("M1", "member"), ("M2", "member"), ("L2", "leader"), ("M3", "member"), ("M4", "member")):
        c[key], c[key + "t"] = register(access, key.lower())
        assert requests.post(f"{API}/admin/requests/{c[key]}/approve", headers=H(admin)).status_code == 200
    c["G"], c["Gt"] = register("guest", "g")
    for lead, mem in (("L", "M1"), ("L", "M2"), ("L2", "M3")):
        assert requests.post(f"{API}/team/invite", json={"username": c[mem]}, headers=H(c[lead + "t"])).status_code == 200
        assert requests.post(f"{API}/team/accept", headers=H(c[mem + "t"])).status_code == 200
    c["bL"], c["bM1"], c["bM2"] = mk(c["Lt"], "TEST_L"), mk(c["M1t"], "TEST_M1"), mk(c["M2t"], "TEST_M2")
    yield c
    m = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    m.builds.delete_many({"id": {"$in": BUILD_IDS}})
    m.builds.delete_many({"owner": {"$in": CREATED}})
    m.users.delete_many({"username": {"$in": CREATED}})
    m.users.delete_many({"deleted_username": {"$in": CREATED}})


# Every team member (L, M1, M2) sees all three builds with correct shared flags
def test_all_teammates_see_all(c):
    owners = {"bL": "L", "bM1": "M1", "bM2": "M2"}
    for who in ("L", "M1", "M2"):
        got = ids(c[who + "t"])
        for b, owner in owners.items():
            assert c[b] in got, f"{who} missing {b}"
            assert got[c[b]]["owner"] == c[owner]
            assert got[c[b]]["shared"] is (owner != who)


# Outsiders cannot see, edit or delete; guests 403
def test_outsiders_blocked(c):
    for who in ("L2", "M3", "M4"):
        got = ids(c[who + "t"])
        for b in ("bL", "bM1", "bM2"):
            assert c[b] not in got
            assert put(c[who + "t"], c[b], "TEST_hack").status_code == 404
            assert requests.delete(f"{API}/builds/{c[b]}", headers=H(c[who + "t"])).status_code == 404
    assert requests.get(f"{API}/builds", headers=H(c["Gt"])).status_code == 403
    assert put(c["Gt"], c["bL"]).status_code == 403
    assert requests.get(f"{API}/builds").status_code == 401


# Any teammate can edit another teammate's build; owner preserved, change visible to all
def test_teammates_edit(c):
    for editor, b, owner in (("M1", "bM2", "M2"), ("M2", "bL", "L"), ("L", "bM1", "M1")):
        r = put(c[editor + "t"], c[b], f"TEST_by_{editor}")
        assert r.status_code == 200, r.text
        assert r.json()["owner"] == c[owner] and r.json()["shared"] is True
        for viewer in ("L", "M1", "M2"):
            got = ids(c[viewer + "t"])[c[b]]
            assert got["customer"] == f"TEST_by_{editor}" and got["params"]["w"] == "12"


# Only the owner can delete
def test_only_owner_deletes(c):
    assert requests.delete(f"{API}/builds/{c['bM2']}", headers=H(c["M1t"])).status_code == 404
    assert requests.delete(f"{API}/builds/{c['bM1']}", headers=H(c["Lt"])).status_code == 404
    assert requests.delete(f"{API}/builds/{c['bL']}", headers=H(c["M2t"])).status_code == 404
    assert c["bM2"] in ids(c["M2t"]) and c["bM1"] in ids(c["M1t"]) and c["bL"] in ids(c["Lt"])
    tmp = mk(c["M1t"], "TEST_tmp")
    assert requests.delete(f"{API}/builds/{tmp}", headers=H(c["M1t"])).status_code == 200
    assert tmp not in ids(c["Lt"]) and tmp not in ids(c["M1t"])


# M2 leaves: no visibility in either direction; rejoin restores
def test_leave_isolates(c, admin):
    assert requests.post(f"{API}/team/leave", headers=H(c["M2t"])).status_code == 200
    got = ids(c["M2t"])
    assert c["bM2"] in got and c["bL"] not in got and c["bM1"] not in got
    for who in ("L", "M1"):
        assert c["bM2"] not in ids(c[who + "t"])
        assert put(c[who + "t"], c["bM2"]).status_code == 404
    assert put(c["M2t"], c["bL"]).status_code == 404
    assert requests.post(f"{API}/team/invite", json={"username": c["M2"]}, headers=H(c["Lt"])).status_code == 200
    assert requests.post(f"{API}/team/accept", headers=H(c["M2t"])).status_code == 200
    assert c["bM2"] in ids(c["Lt"]) and c["bL"] in ids(c["M2t"])


# Leader removes a member: same isolation
def test_leader_remove_isolates(c):
    assert requests.delete(f"{API}/team/members/{c['M2']}", headers=H(c["Lt"])).status_code == 200
    assert c["bM2"] not in ids(c["M1t"]) and c["bM1"] not in ids(c["M2t"])
    requests.post(f"{API}/team/invite", json={"username": c["M2"]}, headers=H(c["Lt"]))
    assert requests.post(f"{API}/team/accept", headers=H(c["M2t"])).status_code == 200


# Revoked member: 403 for them; their builds hidden from team
def test_revoked_member(c, admin):
    assert requests.post(f"{API}/admin/users/{c['M1']}/revoke", headers=H(admin)).status_code == 200
    assert requests.get(f"{API}/builds", headers=H(c["M1t"])).status_code == 403
    assert put(c["M1t"], c["bL"]).status_code == 403
    for who in ("L", "M2"):
        assert c["bM1"] not in ids(c[who + "t"])
        assert put(c[who + "t"], c["bM1"]).status_code == 404
    assert c["bM2"] in ids(c["Lt"]) and c["bL"] in ids(c["M2t"])
    assert requests.post(f"{API}/admin/users/{c['M1']}/grant", headers=H(admin)).status_code == 200
    assert c["bM1"] in ids(c["Lt"])


# Revoked leader: members only see their own
def test_revoked_leader(c, admin):
    assert requests.post(f"{API}/admin/users/{c['L']}/revoke", headers=H(admin)).status_code == 200
    m1, m2 = ids(c["M1t"]), ids(c["M2t"])
    assert c["bM1"] in m1 and c["bM2"] not in m1 and c["bL"] not in m1
    assert c["bM2"] in m2 and c["bM1"] not in m2 and c["bL"] not in m2
    assert put(c["M1t"], c["bM2"]).status_code == 404
    assert put(c["M1t"], c["bL"]).status_code == 404
    assert requests.post(f"{API}/admin/users/{c['L']}/grant", headers=H(admin)).status_code == 200
    assert c["bM2"] in ids(c["M1t"])


# Deleted member: builds don't leak to team nor to a re-registered username
def test_deleted_member_no_leak(c, admin):
    assert requests.delete(f"{API}/admin/users/{c['M2']}", headers=H(admin)).status_code == 200
    for who in ("L", "M1"):
        assert c["bM2"] not in ids(c[who + "t"])
    u, tok = register("member", "m2")
    assert u == c["M2"]
    assert requests.post(f"{API}/admin/requests/{u}/approve", headers=H(admin)).status_code == 200
    assert requests.post(f"{API}/team/invite", json={"username": u}, headers=H(c["Lt"])).status_code == 200
    assert requests.post(f"{API}/team/accept", headers=H(tok)).status_code == 200
    got = ids(tok)
    assert c["bM2"] not in got and c["bL"] in got
    assert c["bM2"] not in ids(c["Lt"])
    assert put(tok, c["bM2"]).status_code == 404
    assert requests.delete(f"{API}/builds/{c['bM2']}", headers=H(tok)).status_code == 404


# Deleted leader: members fall back to own builds only
def test_deleted_leader(c, admin):
    assert requests.delete(f"{API}/admin/users/{c['L']}", headers=H(admin)).status_code == 200
    m1 = ids(c["M1t"])
    assert c["bM1"] in m1 and c["bL"] not in m1
    assert requests.get(f"{API}/auth/me", headers=H(c["M1t"])).json()["team"] == ""
