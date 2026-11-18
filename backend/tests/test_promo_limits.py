# Promo use limits: POST/PUT /api/admin/promos max_uses, used-up gating on register + /auth/upgrade
import uuid
import pytest
import requests
from pymongo import MongoClient


def _env(path, key):
    for line in open(path):
        if line.startswith(f"{key}="):
            return line.split("=", 1)[1].strip().strip('"')


BASE_URL = _env("/app/frontend/.env", "EXPO_PUBLIC_BACKEND_URL").rstrip("/")
DB = MongoClient(_env("/app/backend/.env", "MONGO_URL"))[_env("/app/backend/.env", "DB_NAME")]
USERS, CODES = [], []
TAG = uuid.uuid4().hex[:6]


def _h(t):
    return {"Authorization": f"Bearer {t}"}


def _register(promo="", access="leader"):
    u = f"test_pl_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_PL", "email": f"{u}@example.com", "business": "", "username": u,
                                                              "password": "secret123", "access": access, "promo": promo}, timeout=20)
    if r.status_code == 200:
        USERS.append(r.json()["username"])
    return r, u


def _upgrade(tok, promo, level="leader"):
    return requests.post(f"{BASE_URL}/api/auth/upgrade", json={"level": level, "promo": promo}, headers=_h(tok), timeout=20)


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}, timeout=20)
    assert r.status_code == 200
    return r.json()["access_token"]


@pytest.fixture(scope="module", autouse=True)
def cleanup(admin):
    kb_before = DB.promo_codes.find_one({"code_lc": "krummboys"}, {"_id": 0})
    yield
    for u in USERS:
        requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(admin), timeout=20)
    for c in CODES:
        requests.post(f"{BASE_URL}/api/admin/promos/{c}/off", headers=_h(admin), timeout=20)
    kb = DB.promo_codes.find_one({"code_lc": "krummboys"}, {"_id": 0})
    assert kb["active"] is True and kb.get("max_uses") is None, f"KrummBoys changed: {kb} (before {kb_before})"


def _create(admin, code, **kw):
    r = requests.post(f"{BASE_URL}/api/admin/promos", json={"code": code, **kw}, headers=_h(admin), timeout=20)
    if r.status_code == 200:
        CODES.append(code)
    return r


def _get(admin, code):
    r = requests.get(f"{BASE_URL}/api/admin/promos", headers=_h(admin), timeout=20)
    assert r.status_code == 200
    return next((p for p in r.json() if p["code"].lower() == code.lower()), None)


# Create with / without limit + validation
def test_create_with_limit_and_unlimited(admin):
    r = _create(admin, f"TEST_Lim{TAG}", max_uses=2)
    assert r.status_code == 200, r.text
    assert r.json()["max_uses"] == 2 and r.json()["uses"] == 0 and r.json()["active"] is True
    assert _get(admin, f"TEST_Lim{TAG}")["max_uses"] == 2
    r2 = _create(admin, f"TEST_Unl{TAG}")
    assert r2.status_code == 200 and r2.json()["max_uses"] is None
    r3 = _create(admin, f"TEST_Nul{TAG}", max_uses=None)
    assert r3.status_code == 200 and r3.json()["max_uses"] is None
    assert _get(admin, f"TEST_Unl{TAG}")["max_uses"] is None


@pytest.mark.parametrize("bad", [0, -1, 100001, 2.5, "abc"])
def test_create_invalid_limit_422(admin, bad):
    code = f"TEST_Bad{uuid.uuid4().hex[:6]}"
    r = _create(admin, code, max_uses=bad)
    assert r.status_code == 422, (bad, r.status_code, r.text)
    assert _get(admin, code) is None


def test_create_boundary_limits(admin):
    assert _create(admin, f"TEST_B1{TAG}", max_uses=1).json()["max_uses"] == 1
    assert _create(admin, f"TEST_BX{TAG}", max_uses=100000).json()["max_uses"] == 100000


# PUT limit: set / change / clear / 404 / auth
def test_put_limit_set_change_clear(admin):
    code = f"TEST_Unl{TAG}"
    r = requests.put(f"{BASE_URL}/api/admin/promos/{code.upper()}", json={"max_uses": 5}, headers=_h(admin), timeout=20)
    assert r.status_code == 200 and r.json()["max_uses"] == 5
    assert _get(admin, code)["max_uses"] == 5
    r = requests.put(f"{BASE_URL}/api/admin/promos/{code}", json={"max_uses": 9}, headers=_h(admin), timeout=20)
    assert r.status_code == 200 and _get(admin, code)["max_uses"] == 9
    r = requests.put(f"{BASE_URL}/api/admin/promos/{code}", json={"max_uses": None}, headers=_h(admin), timeout=20)
    assert r.status_code == 200 and r.json()["max_uses"] is None and _get(admin, code)["max_uses"] is None
    r = requests.put(f"{BASE_URL}/api/admin/promos/{code}", json={}, headers=_h(admin), timeout=20)
    assert r.status_code == 200 and r.json()["max_uses"] is None
    for bad in (0, -3, 100001):
        rb = requests.put(f"{BASE_URL}/api/admin/promos/{code}", json={"max_uses": bad}, headers=_h(admin), timeout=20)
        assert rb.status_code == 422, bad
    assert _get(admin, code)["max_uses"] is None


def test_put_unknown_404_and_auth(admin):
    assert requests.put(f"{BASE_URL}/api/admin/promos/NOPE_zz{TAG}", json={"max_uses": 3}, headers=_h(admin), timeout=20).status_code == 404
    assert requests.put(f"{BASE_URL}/api/admin/promos/KrummBoys", json={"max_uses": 3}, timeout=20).status_code == 401
    r, _ = _register(access="guest")
    t = r.json()["access_token"]
    assert requests.put(f"{BASE_URL}/api/admin/promos/KrummBoys", json={"max_uses": 3}, headers=_h(t), timeout=20).status_code == 403
    kb = DB.promo_codes.find_one({"code_lc": "krummboys"})
    assert kb.get("max_uses") is None and kb["active"] is True


# Gating: register (leader + member) and guest upgrade
def test_limit_reached_blocks_register_and_upgrade(admin):
    code = f"TEST_Lim{TAG}"  # max_uses=2
    r1, _ = _register(promo=code, access="leader")
    assert r1.status_code == 200 and r1.json()["tier"] == "full"
    g, gu = _register(access="guest")
    gtok = g.json()["access_token"]
    up = _upgrade(gtok, code.lower(), level="member")
    assert up.status_code == 200 and up.json()["tier"] == "full", up.text
    p = _get(admin, code)
    assert p["uses"] == 2 and p["max_uses"] == 2
    # full now -> leader, member, upgrade all blocked
    for access in ("leader", "member"):
        r, u = _register(promo=code.upper(), access=access)
        assert r.status_code == 400 and r.json()["detail"] == "That promo code has been used up", r.text
        assert DB.users.find_one({"username": u}) is None
    g2, g2u = _register(access="guest")
    g2tok = g2.json()["access_token"]
    up2 = _upgrade(g2tok, code)
    assert up2.status_code == 400 and up2.json()["detail"] == "That promo code has been used up"
    me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(g2tok), timeout=20).json()
    assert me["tier"] == "guest" and me["access_request"] == "none" and me.get("level", "") == ""
    assert _get(admin, code)["uses"] == 2
    # raise limit -> works again
    assert requests.put(f"{BASE_URL}/api/admin/promos/{code}", json={"max_uses": 3}, headers=_h(admin), timeout=20).status_code == 200
    up3 = _upgrade(g2tok, code)
    assert up3.status_code == 200 and up3.json()["tier"] == "full"
    assert _get(admin, code)["uses"] == 3
    r, _ = _register(promo=code)
    assert r.status_code == 400 and "used up" in r.json()["detail"]
    # clear limit -> unlimited
    requests.put(f"{BASE_URL}/api/admin/promos/{code}", json={"max_uses": None}, headers=_h(admin), timeout=20)
    r, _ = _register(promo=code, access="member")
    assert r.status_code == 200 and r.json()["tier"] == "full"


def test_lower_limit_below_uses_blocks(admin):
    code = f"TEST_Lim{TAG}"
    uses = _get(admin, code)["uses"]
    assert requests.put(f"{BASE_URL}/api/admin/promos/{code}", json={"max_uses": 1}, headers=_h(admin), timeout=20).status_code == 200
    p = _get(admin, code)
    assert p["uses"] == uses and p["max_uses"] == 1
    r, _ = _register(promo=code)
    assert r.status_code == 400 and "used up" in r.json()["detail"]


def test_off_code_message_takes_precedence(admin):
    code = f"TEST_Lim{TAG}"
    requests.post(f"{BASE_URL}/api/admin/promos/{code}/off", headers=_h(admin), timeout=20)
    r, _ = _register(promo=code)
    assert r.status_code == 400 and r.json()["detail"] == "That promo code isn't valid"


def test_krummboys_unlimited_still_works(admin):
    kb = _get(admin, "KrummBoys")
    assert kb["max_uses"] is None and kb["active"] is True
    r, _ = _register(promo="krummboys")
    assert r.status_code == 200 and r.json()["tier"] == "full"
    g, _ = _register(access="guest")
    up = _upgrade(g.json()["access_token"], "KrummBoys")
    assert up.status_code == 200 and up.json()["tier"] == "full"
