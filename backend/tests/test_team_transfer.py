# Team leadership transfer (POST /api/team/transfer) regression tests
import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
load_dotenv("/app/backend/.env")
BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
RUN = uuid.uuid4().hex[:6]
PW = "secret123"
USERS = {}  # username -> token
BUILDS = []  # (id, token)


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def register(access, suffix):
    u = f"test_{suffix}_{RUN}".lower()
    r = requests.post(f"{API}/auth/register", json={"name": f"TEST_{suffix}", "email": "delivered@resend.dev", "business": "", "username": u, "password": PW, "access": access, "promo": "KrummBoys"})
    assert r.status_code == 200, r.text
    USERS[u] = r.json()["access_token"]
    return u, r.json()["access_token"]


def me(tok):
    r = requests.get(f"{API}/auth/me", headers=H(tok))
    assert r.status_code == 200, r.text
    return r.json()


def invite_accept(leader_tok, member, member_tok):
    r = requests.post(f"{API}/team/invite", json={"username": member}, headers=H(leader_tok))
    assert r.status_code == 200, r.text
    r = requests.post(f"{API}/team/accept", headers=H(member_tok))
    assert r.status_code == 200, r.text


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{API}/auth/login", data={"username": os.environ["ADMIN_USERNAME"], "password": os.environ["ADMIN_PASSWORD"]})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def ctx():
    c = {}
    c["L"], c["Lt"] = register("leader", "trL")
    c["A"], c["At"] = register("member", "trA")
    c["B"], c["Bt"] = register("member", "trB")
    c["P"], c["Pt"] = register("member", "trP")  # pending invite
    c["O"], c["Ot"] = register("member", "trO")  # not on team
    c["L2"], c["L2t"] = register("leader", "trL2")
    c["X"], c["Xt"] = register("member", "trX")  # on L2's team
    invite_accept(c["Lt"], c["A"], c["At"])
    invite_accept(c["Lt"], c["B"], c["Bt"])
    invite_accept(c["L2t"], c["X"], c["Xt"])
    assert requests.post(f"{API}/team/invite", json={"username": c["P"]}, headers=H(c["Lt"])).status_code == 200
    r = requests.post(f"{API}/builds", json={"customer": "TEST_transfer_build", "summary": "x", "params": {"w": "10"}}, headers=H(c["Lt"]))
    assert r.status_code == 200, r.text
    c["build"] = r.json()["id"]
    BUILDS.append((c["build"], c["Lt"]))
    yield c
    for bid, tok in BUILDS:
        requests.delete(f"{API}/builds/{bid}", headers=H(tok))
    for u, tok in USERS.items():
        requests.post(f"{API}/auth/delete-account", json={"password": PW}, headers=H(tok))


class TestTransferGuards:
    def test_member_cannot_transfer(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["B"]}, headers=H(ctx["At"]))
        assert r.status_code == 403

    def test_non_member_404(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["O"]}, headers=H(ctx["Lt"]))
        assert r.status_code == 404

    def test_pending_invitee_404(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["P"]}, headers=H(ctx["Lt"]))
        assert r.status_code == 404

    def test_other_team_member_404(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["X"]}, headers=H(ctx["Lt"]))
        assert r.status_code == 404

    def test_self_404(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["L"]}, headers=H(ctx["Lt"]))
        assert r.status_code == 404

    def test_empty_username_422(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ""}, headers=H(ctx["Lt"]))
        assert r.status_code == 422

    def test_admin_forbidden(self, ctx, admin):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["A"]}, headers=H(admin))
        assert r.status_code == 403
        assert "admin" in r.json()["detail"].lower()


class TestTransferHappyPath:
    def test_transfer(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": "  " + ctx["A"].upper() + " "}, headers=H(ctx["Lt"]))
        assert r.status_code == 200, r.text
        assert r.json()["username"] == ctx["A"]

    def test_levels_updated(self, ctx):
        a, l = me(ctx["At"]), me(ctx["Lt"])
        assert a["level"] == "leader" and a["team"] == "" and a["invite"] == ""
        assert l["level"] == "member" and l["team"] == ctx["A"]

    def test_new_leader_team_view(self, ctx):
        t = requests.get(f"{API}/team", headers=H(ctx["At"])).json()
        assert t["level"] == "leader"
        assert sorted(m["username"] for m in t["members"]) == sorted([ctx["L"], ctx["B"]])
        assert [m["username"] for m in t["invites"]] == [ctx["P"]]

    def test_old_leader_member_view(self, ctx):
        t = requests.get(f"{API}/team", headers=H(ctx["Lt"])).json()
        assert t["level"] == "member" and t["leader"]["username"] == ctx["A"]

    def test_other_member_moved(self, ctx):
        assert me(ctx["Bt"])["team"] == ctx["A"]
        t = requests.get(f"{API}/team", headers=H(ctx["Bt"])).json()
        assert t["leader"]["username"] == ctx["A"]

    def test_pending_invite_moved_and_accept(self, ctx):
        assert me(ctx["Pt"])["invite"] == ctx["A"]
        r = requests.post(f"{API}/team/accept", headers=H(ctx["Pt"]))
        assert r.status_code == 200 and r.json()["team"] == ctx["A"]

    def test_other_team_untouched(self, ctx):
        assert me(ctx["Xt"])["team"] == ctx["L2"]

    def test_builds_still_shared(self, ctx):
        for tok in (ctx["At"], ctx["Bt"], ctx["Lt"], ctx["Pt"]):
            ids = [b["id"] for b in requests.get(f"{API}/builds", headers=H(tok)).json()]
            assert ctx["build"] in ids

    def test_old_leader_now_blocked_from_leader_actions(self, ctx):
        r = requests.post(f"{API}/team/invite", json={"username": ctx["O"]}, headers=H(ctx["Lt"]))
        assert r.status_code == 403
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["B"]}, headers=H(ctx["Lt"]))
        assert r.status_code == 403

    def test_new_leader_can_invite_and_remove(self, ctx):
        r = requests.post(f"{API}/team/invite", json={"username": ctx["O"]}, headers=H(ctx["At"]))
        assert r.status_code == 200
        r = requests.delete(f"{API}/team/members/{ctx['B']}", headers=H(ctx["At"]))
        assert r.status_code == 200
        assert me(ctx["Bt"])["team"] == ""

    def test_transfer_back(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["L"]}, headers=H(ctx["At"]))
        assert r.status_code == 200
        assert me(ctx["Lt"])["level"] == "leader"
        a = me(ctx["At"])
        assert a["level"] == "member" and a["team"] == ctx["L"]
        assert me(ctx["Ot"])["invite"] == ctx["L"]
        assert me(ctx["Pt"])["team"] == ctx["L"]
