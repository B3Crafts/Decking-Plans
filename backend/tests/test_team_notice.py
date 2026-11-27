# Team Change Alerts: one-time "new Leader" notice (user.team_notice) after POST /api/team/transfer + POST /api/auth/team-notice/ack
import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
RUN = uuid.uuid4().hex[:6]
PW = "secret123"
USERS = {}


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
    assert requests.post(f"{API}/team/invite", json={"username": member}, headers=H(leader_tok)).status_code == 200
    assert requests.post(f"{API}/team/accept", headers=H(member_tok)).status_code == 200


@pytest.fixture(scope="module")
def ctx():
    c = {}
    c["L"], c["Lt"] = register("leader", "tnL")
    c["M1"], c["M1t"] = register("member", "tnM1")
    c["M2"], c["M2t"] = register("member", "tnM2")
    c["M3"], c["M3t"] = register("member", "tnM3")
    c["P"], c["Pt"] = register("member", "tnP")  # pending invitee
    c["O"], c["Ot"] = register("member", "tnO")  # unrelated
    invite_accept(c["Lt"], c["M1"], c["M1t"])
    invite_accept(c["Lt"], c["M2"], c["M2t"])
    invite_accept(c["Lt"], c["M3"], c["M3t"])
    assert requests.post(f"{API}/team/invite", json={"username": c["P"]}, headers=H(c["Lt"])).status_code == 200
    yield c
    for u, tok in USERS.items():
        requests.post(f"{API}/auth/delete-account", json={"password": PW}, headers=H(tok))


class TestTeamNotice:
    def test_no_notice_before_transfer(self, ctx):
        for k in ("Lt", "M1t", "M2t", "M3t", "Pt", "Ot"):
            assert me(ctx[k]).get("team_notice", None) == ""

    def test_transfer(self, ctx):
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["M1"]}, headers=H(ctx["Lt"]))
        assert r.status_code == 200, r.text

    def test_other_members_get_notice(self, ctx):
        assert me(ctx["M2t"])["team_notice"] == ctx["M1"]
        assert me(ctx["M3t"])["team_notice"] == ctx["M1"]

    def test_new_and_old_leader_no_notice(self, ctx):
        assert me(ctx["M1t"])["team_notice"] == ""
        assert me(ctx["Lt"])["team_notice"] == ""

    def test_pending_and_unrelated_no_notice(self, ctx):
        assert me(ctx["Pt"])["team_notice"] == ""
        assert me(ctx["Ot"])["team_notice"] == ""

    def test_login_response_includes_notice(self, ctx):
        r = requests.post(f"{API}/auth/login", data={"username": ctx["M3"], "password": PW})
        assert r.status_code == 200, r.text
        tok = r.json()["access_token"]
        assert me(tok)["team_notice"] == ctx["M1"]

    def test_ack_clears(self, ctx):
        r = requests.post(f"{API}/auth/team-notice/ack", headers=H(ctx["M2t"]))
        assert r.status_code == 200, r.text
        assert r.json()["team_notice"] == "" and r.json()["username"] == ctx["M2"]
        assert me(ctx["M2t"])["team_notice"] == ""
        # other member's notice untouched
        assert me(ctx["M3t"])["team_notice"] == ctx["M1"]

    def test_second_ack_harmless(self, ctx):
        r = requests.post(f"{API}/auth/team-notice/ack", headers=H(ctx["M2t"]))
        assert r.status_code == 200
        assert me(ctx["M2t"])["team_notice"] == ""

    def test_ack_requires_auth(self):
        assert requests.post(f"{API}/auth/team-notice/ack").status_code == 401

    def test_transfer_back_notices(self, ctx):
        # M1 hands back to L: M2, M3 get notice=L; M1 (old leader) and L (new) none
        r = requests.post(f"{API}/team/transfer", json={"username": ctx["L"]}, headers=H(ctx["M1t"]))
        assert r.status_code == 200, r.text
        assert me(ctx["M2t"])["team_notice"] == ctx["L"]
        assert me(ctx["M3t"])["team_notice"] == ctx["L"]
        assert me(ctx["Lt"])["team_notice"] == ""
        assert me(ctx["M1t"])["team_notice"] == ""

    def test_removed_member_keeps_stale_notice(self, ctx):
        # Observation: removing a member doesn't clear team_notice
        r = requests.delete(f"{API}/team/members/{ctx['M3']}", headers=H(ctx["Lt"]))
        assert r.status_code == 200
        m3 = me(ctx["M3t"])
        print(f"removed member team={m3['team']!r} team_notice={m3['team_notice']!r}")
        assert m3["team"] == ""
        assert m3["team_notice"] == "", "removed member still has stale 'new Leader' notice"
