# Admin promo code management: list / create / on|off / usage counts / signup gating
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
CREATED_USERS, CREATED_CODES = [], []
CODE = f"TEST_Promo{uuid.uuid4().hex[:6]}"


def _h(t):
    return {"Authorization": f"Bearer {t}"}


def _register(tag, promo="", access="leader"):
    u = f"test_ap_{tag}_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_AP", "email": f"{u}@example.com", "business": "", "username": u,
                                                              "password": "secret123", "access": access, "promo": promo}, timeout=20)
    if r.status_code == 200:
        CREATED_USERS.append(r.json()["username"])
    return r


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}, timeout=20)
    assert r.status_code == 200
    return r.json()["access_token"]


@pytest.fixture(scope="module", autouse=True)
def cleanup(admin):
    yield
    if CREATED_USERS:
        DB.users.delete_many({"username": {"$in": CREATED_USERS}})
    if CREATED_CODES:
        DB.promo_codes.delete_many({"code_lc": {"$in": [c.lower() for c in CREATED_CODES]}})
    requests.post(f"{BASE_URL}/api/admin/promos/KrummBoys/on", headers=_h(admin), timeout=20)


def _get(admin, code):
    r = requests.get(f"{BASE_URL}/api/admin/promos", headers=_h(admin), timeout=20)
    assert r.status_code == 200
    return next((p for p in r.json() if p["code"].lower() == code.lower()), None)


# Auth guards
def test_no_token_401():
    assert requests.get(f"{BASE_URL}/api/admin/promos", timeout=20).status_code == 401
    assert requests.post(f"{BASE_URL}/api/admin/promos", json={"code": "abcde"}, timeout=20).status_code == 401
    assert requests.post(f"{BASE_URL}/api/admin/promos/KrummBoys/off", timeout=20).status_code == 401


def test_non_admin_403():
    r = _register("guest", access="guest")
    assert r.status_code == 200
    t = r.json()["access_token"]
    assert requests.get(f"{BASE_URL}/api/admin/promos", headers=_h(t), timeout=20).status_code == 403
    assert requests.post(f"{BASE_URL}/api/admin/promos", json={"code": "TEST_nope"}, headers=_h(t), timeout=20).status_code == 403
    assert requests.post(f"{BASE_URL}/api/admin/promos/KrummBoys/off", headers=_h(t), timeout=20).status_code == 403
    assert _get_kb_active()


def _get_kb_active():
    return DB.promo_codes.find_one({"code_lc": "krummboys"})["active"] is True


# List / seeded KrummBoys
def test_list_krummboys_seeded(admin):
    p = _get(admin, "KrummBoys")
    assert p is not None and p["active"] is True
    assert isinstance(p["uses"], int) and isinstance(p["recent"], list) and isinstance(p["created_at"], str)
    expected = DB.users.count_documents({"$or": [{"promo_lc": "krummboys"}, {"promo": {"$regex": "^krummboys$", "$options": "i"}}]})
    assert p["uses"] == expected
    assert len(p["recent"]) <= 5


def test_krummboys_signup_increments_uses(admin):
    before = _get(admin, "KrummBoys")["uses"]
    r = _register("kb", promo="kRuMmBoYs")
    assert r.status_code == 200
    u = r.json()["username"]
    me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(r.json()["access_token"]), timeout=20).json()
    assert me.get("tier") == "full"
    p = _get(admin, "KrummBoys")
    assert p["uses"] == before + 1 and p["recent"][0] == u


# Create
def test_create_and_validation(admin):
    r = requests.post(f"{BASE_URL}/api/admin/promos", json={"code": CODE}, headers=_h(admin), timeout=20)
    assert r.status_code == 200, r.text
    CREATED_CODES.append(CODE)
    d = r.json()
    assert d["code"] == CODE and d["active"] is True and d["uses"] == 0 and d["recent"] == []
    assert _get(admin, CODE)["active"] is True
    # duplicate (case-insensitive)
    for dup in (CODE, CODE.upper(), CODE.lower()):
        r2 = requests.post(f"{BASE_URL}/api/admin/promos", json={"code": dup}, headers=_h(admin), timeout=20)
        assert r2.status_code == 409 and "already exists" in r2.json()["detail"]
    r3 = requests.post(f"{BASE_URL}/api/admin/promos", json={"code": "krummboys"}, headers=_h(admin), timeout=20)
    assert r3.status_code == 409
    for bad in ("ab", "has space", "x" * 41, "bad!code", ""):
        assert requests.post(f"{BASE_URL}/api/admin/promos", json={"code": bad}, headers=_h(admin), timeout=20).status_code == 422, bad


def test_new_code_signup_and_toggle(admin):
    r = _register("new", promo=CODE.lower())
    assert r.status_code == 200
    me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(r.json()["access_token"]), timeout=20).json()
    assert me.get("tier") == "full"
    assert _get(admin, CODE)["uses"] == 1
    # off
    r = requests.post(f"{BASE_URL}/api/admin/promos/{CODE.upper()}/off", headers=_h(admin), timeout=20)
    assert r.status_code == 200 and r.json()["active"] is False and r.json()["uses"] == 1
    r = _register("off", promo=CODE)
    assert r.status_code == 400 and r.json()["detail"] == "That promo code isn't valid"
    assert _get(admin, CODE)["uses"] == 1
    # on again
    r = requests.post(f"{BASE_URL}/api/admin/promos/{CODE}/on", headers=_h(admin), timeout=20)
    assert r.status_code == 200 and r.json()["active"] is True
    r = _register("on", promo=CODE)
    assert r.status_code == 200
    assert _get(admin, CODE)["uses"] == 2


def test_krummboys_off_then_on(admin):
    r = requests.post(f"{BASE_URL}/api/admin/promos/krummboys/off", headers=_h(admin), timeout=20)
    try:
        assert r.status_code == 200 and r.json()["active"] is False and r.json()["code"] == "KrummBoys"
        r2 = _register("kboff", promo="KrummBoys")
        assert r2.status_code == 400
    finally:
        r3 = requests.post(f"{BASE_URL}/api/admin/promos/KrummBoys/on", headers=_h(admin), timeout=20)
    assert r3.status_code == 200 and r3.json()["active"] is True
    assert _register("kbon", promo="KrummBoys").status_code == 200


def test_unknown_404(admin):
    assert requests.post(f"{BASE_URL}/api/admin/promos/NOPE_doesnotexist/on", headers=_h(admin), timeout=20).status_code == 404
    assert requests.post(f"{BASE_URL}/api/admin/promos/NOPE_doesnotexist/off", headers=_h(admin), timeout=20).status_code == 404
    assert requests.post(f"{BASE_URL}/api/admin/promos/KrummBoys/toggle", headers=_h(admin), timeout=20).status_code == 404
    assert _get_kb_active()


def test_wrong_code_still_400():
    r = _register("wrong", promo="definitely_not_a_code")
    assert r.status_code == 400
