# Team pricing API (GET/PUT /api/team/prices): Leader edits, Members of the team view, others isolated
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
JOIST = "Joists|2x10 x 12'"
SCREWS = 'Deck screws|2-1/2" exterior screws'
Z = {"dealer_markup": 0, "customer_markup": 0}  # markups default to 0


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def register(access, suffix):
    u = f"test_pr{suffix}_{RUN}"
    body = {"name": f"TEST_{suffix}", "email": "delivered@resend.dev", "business": "", "username": u, "password": "secret123", "access": access}
    if access != "guest":
        body["promo"] = "KrummBoys"
    r = requests.post(f"{API}/auth/register", json=body)
    assert r.status_code == 200, r.text
    CREATED.append(u)
    return u, r.json()["access_token"]


@pytest.fixture(scope="module")
def ctx():
    c = {}
    c["leader"], c["lt"] = register("leader", "ld")
    c["leader2"], c["l2t"] = register("leader", "l2")
    c["member"], c["mt"] = register("member", "mb")
    c["solo"], c["st"] = register("member", "so")
    c["guest"], c["gt"] = register("guest", "gs")
    r = requests.post(f"{API}/team/invite", json={"username": c["member"]}, headers=H(c["lt"]))
    assert r.status_code == 200, r.text
    r = requests.post(f"{API}/team/accept", headers=H(c["mt"]))
    assert r.status_code == 200, r.text
    yield c
    for u, t in ((c["member"], c["mt"]), (c["solo"], c["st"]), (c["guest"], c["gt"]), (c["leader"], c["lt"]), (c["leader2"], c["l2t"])):
        requests.post(f"{API}/auth/delete-account", json={"password": "secret123"}, headers=H(t))
    m = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    m.team_prices.delete_many({"_id": {"$in": CREATED}})
    m.users.delete_many({"username": {"$regex": f"^test_pr[a-z0-9]+_{RUN}(#deleted-[0-9a-f]+)?$"}})


def test_leader_empty_initially(ctx):
    r = requests.get(f"{API}/team/prices", headers=H(ctx["lt"]))
    assert r.status_code == 200
    assert r.json() == {"prices": {}, "can_edit": True, **Z}


def test_leader_put_and_get(ctx):
    body = {"prices": {JOIST: 24.5, SCREWS: 39.999, "Deck boards|5/4x6 x 16'": 0, "  ": 5, "Neg|x": -3}}
    r = requests.put(f"{API}/team/prices", json=body, headers=H(ctx["lt"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["can_edit"] is True
    assert d["prices"] == {JOIST: 24.5, SCREWS: 40.0}
    g = requests.get(f"{API}/team/prices", headers=H(ctx["lt"])).json()
    assert g["prices"] == {JOIST: 24.5, SCREWS: 40.0}


def test_member_sees_leader_prices_readonly(ctx):
    g = requests.get(f"{API}/team/prices", headers=H(ctx["mt"]))
    assert g.status_code == 200
    assert g.json() == {"prices": {JOIST: 24.5, SCREWS: 40.0}, "can_edit": False, **Z}


def test_member_cannot_put(ctx):
    r = requests.put(f"{API}/team/prices", json={"prices": {JOIST: 1}}, headers=H(ctx["mt"]))
    assert r.status_code == 403
    assert requests.get(f"{API}/team/prices", headers=H(ctx["lt"])).json()["prices"][JOIST] == 24.5


def test_other_leader_isolated(ctx):
    g = requests.get(f"{API}/team/prices", headers=H(ctx["l2t"])).json()
    assert g == {"prices": {}, "can_edit": True, **Z}


def test_solo_member_sees_nothing(ctx):
    g = requests.get(f"{API}/team/prices", headers=H(ctx["st"]))
    assert g.status_code == 200
    assert g.json() == {"prices": {}, "can_edit": False, **Z}
    assert requests.put(f"{API}/team/prices", json={"prices": {JOIST: 1}}, headers=H(ctx["st"])).status_code == 403


def test_guest_forbidden(ctx):
    assert requests.get(f"{API}/team/prices", headers=H(ctx["gt"])).status_code == 403
    assert requests.put(f"{API}/team/prices", json={"prices": {JOIST: 1}}, headers=H(ctx["gt"])).status_code == 403


def test_unauthenticated(ctx):
    assert requests.get(f"{API}/team/prices").status_code == 401


def test_invalid_payload(ctx):
    r = requests.put(f"{API}/team/prices", json={"prices": {JOIST: "abc"}}, headers=H(ctx["lt"]))
    assert r.status_code == 422
    r = requests.put(f"{API}/team/prices", json={"prices": {f"k{i}": 1 for i in range(2001)}}, headers=H(ctx["lt"]))
    assert r.status_code == 400
    assert requests.get(f"{API}/team/prices", headers=H(ctx["lt"])).json()["prices"] == {JOIST: 24.5, SCREWS: 40.0}


def test_clear_prices(ctx):
    r = requests.put(f"{API}/team/prices", json={"prices": {}}, headers=H(ctx["lt"]))
    assert r.status_code == 200 and r.json()["prices"] == {}
    assert requests.get(f"{API}/team/prices", headers=H(ctx["mt"])).json()["prices"] == {}


def test_member_loses_prices_after_leaving(ctx):
    requests.put(f"{API}/team/prices", json={"prices": {JOIST: 10}}, headers=H(ctx["lt"]))
    r = requests.post(f"{API}/team/leave", headers=H(ctx["mt"]))
    if r.status_code == 404:
        pytest.skip("no /team/leave endpoint")
    assert r.status_code == 200, r.text
    assert requests.get(f"{API}/team/prices", headers=H(ctx["mt"])).json()["prices"] == {}


# Team keeps its price list when the Leader hands the team to a Member
def test_prices_follow_transfer(ctx):
    nl, nlt = register("leader", "tl")
    nm, nmt = register("member", "tm")
    try:
        assert requests.post(f"{API}/team/invite", json={"username": nm}, headers=H(nlt)).status_code == 200
        assert requests.post(f"{API}/team/accept", headers=H(nmt)).status_code == 200
        requests.put(f"{API}/team/prices", json={"prices": {JOIST: 11}}, headers=H(nlt))
        r = requests.post(f"{API}/team/transfer", json={"username": nm}, headers=H(nlt))
        assert r.status_code == 200, r.text
        g = requests.get(f"{API}/team/prices", headers=H(nmt)).json()
        assert g["can_edit"] is True
        assert g["prices"] == {JOIST: 11}, f"new Leader lost the team's prices: {g}"
    finally:
        for t in (nmt, nlt):
            requests.post(f"{API}/auth/delete-account", json={"password": "secret123"}, headers=H(t))


# A new account reusing a deleted Leader's username must not inherit the old price list
def test_deleted_leader_prices_not_inherited(ctx):
    u, t = register("leader", "dl")
    requests.put(f"{API}/team/prices", json={"prices": {JOIST: 99}}, headers=H(t))
    assert requests.post(f"{API}/auth/delete-account", json={"password": "secret123"}, headers=H(t)).status_code == 200
    body = {"name": "TEST_dl", "email": "delivered@resend.dev", "business": "", "username": u, "password": "secret123", "access": "leader", "promo": "KrummBoys"}
    r = requests.post(f"{API}/auth/register", json=body)
    if r.status_code != 200:
        pytest.skip(f"username not reusable: {r.status_code}")
    t2 = r.json()["access_token"]
    try:
        g = requests.get(f"{API}/team/prices", headers=H(t2)).json()
        assert g["prices"] == {}, f"new account inherited deleted Leader's prices: {g}"
    finally:
        requests.post(f"{API}/auth/delete-account", json={"password": "secret123"}, headers=H(t2))


# ---- Dealer / customer markup % (stored with the team's price list) ----
def _team(tag):
    ld, lt = register("leader", f"m{tag}l")
    mb, mt = register("member", f"m{tag}m")
    assert requests.post(f"{API}/team/invite", json={"username": mb}, headers=H(lt)).status_code == 200
    assert requests.post(f"{API}/team/accept", headers=H(mt)).status_code == 200
    return ld, lt, mb, mt


def _drop(*toks):
    for t in toks:
        requests.post(f"{API}/auth/delete-account", json={"password": "secret123"}, headers=H(t))


def test_markups_put_get_member_and_validation(ctx):
    ld, lt, mb, mt = _team("a")
    try:
        r = requests.put(f"{API}/team/prices", json={"prices": {JOIST: 10}, "dealer_markup": 25, "customer_markup": 40.5}, headers=H(lt))
        assert r.status_code == 200, r.text
        assert r.json()["dealer_markup"] == 25 and r.json()["customer_markup"] == 40.5
        for t, edit in ((lt, True), (mt, False)):
            g = requests.get(f"{API}/team/prices", headers=H(t)).json()
            assert g == {"prices": {JOIST: 10}, "can_edit": edit, "dealer_markup": 25, "customer_markup": 40.5}
        # rounding to 2 decimals, boundaries 0 / 1000
        r = requests.put(f"{API}/team/prices", json={"prices": {JOIST: 10}, "dealer_markup": 12.3456, "customer_markup": 1000}, headers=H(lt))
        assert r.status_code == 200 and r.json()["dealer_markup"] == 12.35 and r.json()["customer_markup"] == 1000
        for bad in ({"dealer_markup": -1}, {"customer_markup": -0.01}, {"dealer_markup": 1000.01}, {"customer_markup": "abc"}):
            r = requests.put(f"{API}/team/prices", json={"prices": {JOIST: 10}, **bad}, headers=H(lt))
            assert r.status_code == 422, (bad, r.status_code)
        g = requests.get(f"{API}/team/prices", headers=H(lt)).json()
        assert g["dealer_markup"] == 12.35 and g["customer_markup"] == 1000, "invalid PUT changed stored markups"
        # Members can't set markups
        assert requests.put(f"{API}/team/prices", json={"prices": {}, "dealer_markup": 5}, headers=H(mt)).status_code == 403
        # omitting markups resets them to 0 (full replace)
        r = requests.put(f"{API}/team/prices", json={"prices": {JOIST: 10}}, headers=H(lt))
        assert r.json()["dealer_markup"] == 0 and r.json()["customer_markup"] == 0
    finally:
        _drop(mt, lt)


def test_markups_follow_transfer(ctx):
    ld, lt, mb, mt = _team("b")
    try:
        requests.put(f"{API}/team/prices", json={"prices": {JOIST: 11}, "dealer_markup": 15, "customer_markup": 30}, headers=H(lt))
        r = requests.post(f"{API}/team/transfer", json={"username": mb}, headers=H(lt))
        assert r.status_code == 200, r.text
        g = requests.get(f"{API}/team/prices", headers=H(mt)).json()
        assert g == {"prices": {JOIST: 11}, "can_edit": True, "dealer_markup": 15, "customer_markup": 30}, g
        o = requests.get(f"{API}/team/prices", headers=H(lt)).json()  # old Leader is now a Member of the team
        assert o == {"prices": {JOIST: 11}, "can_edit": False, "dealer_markup": 15, "customer_markup": 30}, o
    finally:
        _drop(mt, lt)


# Edge: markups set but no item prices yet - do they still follow the Leader role?
def test_markups_without_prices_follow_transfer(ctx):
    ld, lt, mb, mt = _team("c")
    try:
        requests.put(f"{API}/team/prices", json={"prices": {}, "dealer_markup": 20, "customer_markup": 35}, headers=H(lt))
        assert requests.post(f"{API}/team/transfer", json={"username": mb}, headers=H(lt)).status_code == 200
        g = requests.get(f"{API}/team/prices", headers=H(mt)).json()
        assert g["dealer_markup"] == 20 and g["customer_markup"] == 35, f"markups lost on transfer when no items priced: {g}"
    finally:
        _drop(mt, lt)
