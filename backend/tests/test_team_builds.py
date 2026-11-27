# Team (Leader/Member) + cloud Builds API regression tests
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


def register(access, suffix):
    u = f"test_{suffix}_{RUN}"
    r = requests.post(f"{API}/auth/register", json={"name": f"TEST_{suffix}", "email": "delivered@resend.dev", "business": "", "username": u, "password": "secret123", "access": access})
    assert r.status_code == 200, r.text
    CREATED.append(u)
    return u, r.json()


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{API}/auth/login", data={"username": "bbengtson", "password": os.environ["ADMIN_PASSWORD"]})
    assert r.status_code == 200
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def ctx(admin):
    c = {}
    c["leader"], t = register("leader", "ld")
    assert t["level"] == "leader" and t["access_request"] == "approved" and t["tier"] == "full"
    c["leader_tok"] = t["access_token"]
    c["leader2"], t = register("leader", "ld2")
    c["leader2_tok"] = t["access_token"]
    c["member"], t = register("member", "mb")
    assert t["level"] == "member" and t["access_request"] == "approved"
    c["member_tok"] = t["access_token"]
    # No approval queue anymore: a Member whose access the admin removed stands in for "not full"
    c["pending_member"], t = register("member", "pm")
    c["pending_tok"] = t["access_token"]
    assert requests.post(f"{API}/admin/users/{c['pending_member']}/revoke", headers=H(admin)).status_code == 200
    c["guest"], t = register("guest", "gs")
    assert t["level"] == "" and t["access_request"] == "none"
    c["guest_tok"] = t["access_token"]
    c["legacy"], t = register("full", "lg")
    assert t["level"] == "leader"
    c["legacy_tok"] = t["access_token"]
    yield c
    # cleanup only what we created
    m = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    m.builds.delete_many({"owner": {"$in": CREATED}})
    m.users.delete_many({"username": {"$in": CREATED}})
    m.users.delete_many({"deleted_username": {"$in": CREATED}})


# Sign-ups skip the admin queue and are full right away (approve finds nothing)
def test_admin_requests_and_approve(admin, ctx):
    reqs = {r["username"] for r in requests.get(f"{API}/admin/requests", headers=H(admin)).json()}
    for u in (ctx["leader"], ctx["leader2"], ctx["member"], ctx["legacy"]):
        assert u not in reqs
        assert requests.post(f"{API}/admin/requests/{u}/approve", headers=H(admin)).status_code == 404
    me = requests.get(f"{API}/auth/me", headers=H(ctx["member_tok"])).json()
    assert me["tier"] == "full" and me["level"] == "member" and me["team"] == "" and me["invite"] == ""
    users = {u["username"]: u for u in requests.get(f"{API}/admin/users", headers=H(admin)).json()}
    assert users[ctx["member"]]["level"] == "member" and users[ctx["leader"]]["level"] == "leader"


def test_admin_me_is_leader(admin):
    me = requests.get(f"{API}/auth/me", headers=H(admin)).json()
    assert me["level"] == "leader"
    assert requests.get(f"{API}/team", headers=H(admin)).json()["level"] == "leader"


# Permission checks
def test_team_permissions(ctx):
    assert requests.get(f"{API}/team", headers=H(ctx["guest_tok"])).status_code == 403
    assert requests.get(f"{API}/team", headers=H(ctx["pending_tok"])).status_code == 403
    assert requests.post(f"{API}/team/invite", json={"username": ctx["member"]}, headers=H(ctx["member_tok"])).status_code == 403
    assert requests.post(f"{API}/team/accept", headers=H(ctx["leader_tok"])).status_code == 403
    assert requests.get(f"{API}/builds", headers=H(ctx["guest_tok"])).status_code == 403
    assert requests.post(f"{API}/builds", json={"customer": "x", "params": {}}, headers=H(ctx["guest_tok"])).status_code == 403
    assert requests.get(f"{API}/team").status_code == 401


def test_invite_errors(ctx):
    h = H(ctx["leader_tok"])
    assert requests.post(f"{API}/team/invite", json={"username": ctx["leader2"]}, headers=h).status_code == 404
    assert requests.post(f"{API}/team/invite", json={"username": ctx["guest"]}, headers=h).status_code == 404
    assert requests.post(f"{API}/team/invite", json={"username": "bbengtson"}, headers=h).status_code == 404
    assert requests.post(f"{API}/team/invite", json={"username": "nope_" + RUN}, headers=h).status_code == 404
    assert requests.post(f"{API}/team/invite", json={"username": ctx["pending_member"]}, headers=h).status_code == 409
    assert requests.post(f"{API}/team/accept", headers=H(ctx["member_tok"])).status_code == 404


def test_invite_cancel_decline_accept(ctx):
    h = H(ctx["leader_tok"])
    r = requests.post(f"{API}/team/invite", json={"username": "  " + ctx["member"].upper() + " "}, headers=h)
    assert r.status_code == 200 and r.json()["username"] == ctx["member"]
    t = requests.get(f"{API}/team", headers=h).json()
    assert [p["username"] for p in t["invites"]] == [ctx["member"]] and t["members"] == []
    assert requests.get(f"{API}/auth/me", headers=H(ctx["member_tok"])).json()["invite"] == ctx["leader"]
    mt = requests.get(f"{API}/team", headers=H(ctx["member_tok"])).json()
    assert mt["level"] == "member" and mt["invite"]["username"] == ctx["leader"] and mt["leader"] is None
    # cancel
    assert requests.delete(f"{API}/team/invite/{ctx['member']}", headers=h).status_code == 200
    assert requests.get(f"{API}/team", headers=h).json()["invites"] == []
    # re-invite and decline
    requests.post(f"{API}/team/invite", json={"username": ctx["member"]}, headers=h)
    assert requests.post(f"{API}/team/decline", headers=H(ctx["member_tok"])).status_code == 200
    assert requests.get(f"{API}/auth/me", headers=H(ctx["member_tok"])).json()["invite"] == ""
    # re-invite and accept
    requests.post(f"{API}/team/invite", json={"username": ctx["member"]}, headers=h)
    r = requests.post(f"{API}/team/accept", headers=H(ctx["member_tok"]))
    assert r.status_code == 200 and r.json()["team"] == ctx["leader"]
    me = requests.get(f"{API}/auth/me", headers=H(ctx["member_tok"])).json()
    assert me["team"] == ctx["leader"] and me["invite"] == ""
    assert [p["username"] for p in requests.get(f"{API}/team", headers=h).json()["members"]] == [ctx["member"]]
    # already on team / other team
    assert requests.post(f"{API}/team/invite", json={"username": ctx["member"]}, headers=h).status_code == 409
    assert requests.post(f"{API}/team/invite", json={"username": ctx["member"]}, headers=H(ctx["leader2_tok"])).status_code == 409


def test_builds_sharing(ctx):
    lh, mh = H(ctx["leader_tok"]), H(ctx["member_tok"])
    r = requests.post(f"{API}/builds", json={"customer": " TEST_Leader build ", "summary": "12x16", "params": {"w": "12", "l": "16"}}, headers=lh)
    assert r.status_code == 200
    lb = r.json()
    assert lb["owner"] == ctx["leader"] and lb["shared"] is False and lb["customer"] == "TEST_Leader build"
    ctx["lb"] = lb["id"]
    r = requests.post(f"{API}/builds", json={"customer": "TEST_Member own", "summary": "", "params": {"w": "8"}}, headers=mh)
    mb = r.json()
    ctx["mb"] = mb["id"]
    # member sees both, leader's is shared
    mlist = {b["id"]: b for b in requests.get(f"{API}/builds", headers=mh).json()}
    assert mlist[lb["id"]]["shared"] is True and mlist[mb["id"]]["shared"] is False
    # team-wide sharing: leader also sees member's build (shared=True)
    llist = {b["id"]: b for b in requests.get(f"{API}/builds", headers=lh).json()}
    assert lb["id"] in llist and mb["id"] in llist and llist[mb["id"]]["shared"] is True
    # other leader can't see/edit
    assert lb["id"] not in {b["id"] for b in requests.get(f"{API}/builds", headers=H(ctx["leader2_tok"])).json()}
    assert requests.put(f"{API}/builds/{lb['id']}", json={"customer": "hack", "params": {}}, headers=H(ctx["leader2_tok"])).status_code == 404
    # member edits shared
    r = requests.put(f"{API}/builds/{lb['id']}", json={"customer": "TEST_Edited by member", "summary": "14x16", "params": {"w": "14", "l": "16"}}, headers=mh)
    assert r.status_code == 200 and r.json()["shared"] is True and r.json()["owner"] == ctx["leader"]
    got = [b for b in requests.get(f"{API}/builds", headers=lh).json() if b["id"] == lb["id"]][0]
    assert got["customer"] == "TEST_Edited by member" and got["params"]["w"] == "14"
    # member cannot delete shared
    assert requests.delete(f"{API}/builds/{lb['id']}", headers=mh).status_code == 404
    # validation
    assert requests.post(f"{API}/builds", json={"customer": "", "params": {}}, headers=lh).status_code == 422
    assert requests.put(f"{API}/builds/nonexistent", json={"customer": "x", "params": {}}, headers=lh).status_code == 404


def test_leave_and_remove(ctx):
    lh, mh = H(ctx["leader_tok"]), H(ctx["member_tok"])
    assert requests.post(f"{API}/team/leave", headers=mh).status_code == 200
    ids = {b["id"] for b in requests.get(f"{API}/builds", headers=mh).json()}
    assert ctx["lb"] not in ids and ctx["mb"] in ids
    assert requests.put(f"{API}/builds/{ctx['lb']}", json={"customer": "x", "params": {}}, headers=mh).status_code == 404
    # rejoin then leader removes
    requests.post(f"{API}/team/invite", json={"username": ctx["member"]}, headers=lh)
    requests.post(f"{API}/team/accept", headers=mh)
    assert requests.delete(f"{API}/team/members/{ctx['member']}", headers=lh).status_code == 200
    assert requests.get(f"{API}/auth/me", headers=mh).json()["team"] == ""
    assert requests.delete(f"{API}/team/members/{ctx['member']}", headers=lh).status_code == 404


def test_legacy_full_leader_and_delete(ctx):
    h = H(ctx["legacy_tok"])
    assert requests.get(f"{API}/team", headers=h).json()["level"] == "leader"
    b = requests.post(f"{API}/builds", json={"customer": "TEST_legacy", "params": {}}, headers=h).json()
    assert requests.delete(f"{API}/builds/{b['id']}", headers=h).status_code == 200
    assert b["id"] not in {x["id"] for x in requests.get(f"{API}/builds", headers=h).json()}
    lh = H(ctx["leader_tok"])
    assert requests.delete(f"{API}/builds/{ctx['lb']}", headers=lh).status_code == 200
