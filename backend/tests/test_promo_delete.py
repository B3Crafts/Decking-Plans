# Admin promo soft-delete: DELETE /api/admin/promos/{code}, revive via POST, existing users keep access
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


def _h(t):
    return {"Authorization": f"Bearer {t}"}


def _code(tag):
    c = f"TEST_Del{tag}{uuid.uuid4().hex[:6]}"
    CREATED_CODES.append(c)
    return c


def _register(promo="", access="leader"):
    u = f"test_pd_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_PD", "email": f"{u}@example.com", "business": "", "username": u,
                                                              "password": "secret123", "access": access, "promo": promo}, timeout=20)
    if r.status_code == 200:
        CREATED_USERS.append(u)
    return r


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}, timeout=20)
    assert r.status_code == 200
    return r.json()["access_token"]


@pytest.fixture(scope="module", autouse=True)
def cleanup(admin):
    yield
    for u in CREATED_USERS:
        requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(admin), timeout=20)
    for c in CREATED_CODES:
        DB.promo_codes.delete_one({"code_lc": c.lower()})


def _list(admin):
    r = requests.get(f"{BASE_URL}/api/admin/promos", headers=_h(admin), timeout=20)
    assert r.status_code == 200
    return r.json()


def _get(admin, code):
    return next((p for p in _list(admin) if p["code"].lower() == code.lower()), None)


def _create(admin, code, **kw):
    return requests.post(f"{BASE_URL}/api/admin/promos", headers=_h(admin), json={"code": code, **kw}, timeout=20)


def _delete(tok, code):
    return requests.delete(f"{BASE_URL}/api/admin/promos/{code}", headers=_h(tok) if tok else {}, timeout=20)


# Auth guards
def test_delete_requires_admin(admin):
    c = _code("Auth")
    assert _create(admin, c).status_code == 200
    assert _delete(None, c).status_code == 401
    assert _delete("garbage.token.x", c).status_code == 401
    r = _register()
    assert r.status_code == 200
    assert _delete(r.json()["access_token"], c).status_code == 403
    assert _get(admin, c) is not None


def test_delete_unknown_404(admin):
    r = _delete(admin, f"TEST_nope{uuid.uuid4().hex[:6]}")
    assert r.status_code == 404
    assert r.json()["detail"] == "Promo code not found"


# Core soft-delete
def test_delete_hides_and_blocks(admin):
    c = _code("Core")
    assert _create(admin, c, max_uses=5).status_code == 200
    r = _delete(admin, c.upper())  # case-insensitive
    assert r.status_code == 200, r.text
    assert r.json()["deleted"] is True
    assert _get(admin, c) is None
    doc = DB.promo_codes.find_one({"code_lc": c.lower()})
    assert doc and doc["deleted"] is True and doc["active"] is False and doc.get("deleted_at")
    # second delete
    assert _delete(admin, c).status_code == 404
    # signup blocked
    r = _register(promo=c)
    assert r.status_code == 400 and r.json()["detail"] == "That promo code isn't valid"
    # upgrade blocked
    g = _register(access="guest")
    assert g.status_code == 200
    r = requests.post(f"{BASE_URL}/api/auth/upgrade", headers=_h(g.json()["access_token"]), json={"level": "leader", "promo": c}, timeout=20)
    assert r.status_code == 400 and r.json()["detail"] == "That promo code isn't valid"
    me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(g.json()["access_token"]), timeout=20).json()
    assert me["tier"] == "guest" and me["access_request"] == "none"
    # on/off/limit 404
    for st in ("on", "off"):
        assert requests.post(f"{BASE_URL}/api/admin/promos/{c}/{st}", headers=_h(admin), timeout=20).status_code == 404
    assert requests.put(f"{BASE_URL}/api/admin/promos/{c}", headers=_h(admin), json={"max_uses": 3}, timeout=20).status_code == 404
    # on must not reactivate
    assert DB.promo_codes.find_one({"code_lc": c.lower()})["active"] is False


def test_delete_turned_off_code(admin):
    c = _code("Off")
    assert _create(admin, c).status_code == 200
    assert requests.post(f"{BASE_URL}/api/admin/promos/{c}/off", headers=_h(admin), timeout=20).status_code == 200
    assert _delete(admin, c).status_code == 200
    assert _get(admin, c) is None


def test_existing_users_keep_access(admin):
    c = _code("Keep")
    assert _create(admin, c).status_code == 200
    r = _register(promo=c)
    assert r.status_code == 200
    tok = r.json()["access_token"]
    assert _delete(admin, c).status_code == 200
    me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(tok), timeout=20)
    assert me.status_code == 200 and me.json()["tier"] == "full"
    # re-login works and still full
    lr = requests.post(f"{BASE_URL}/api/auth/login", data={"username": r.json()["username"], "password": "secret123"}, timeout=20)
    assert lr.status_code == 200
    me2 = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(lr.json()["access_token"]), timeout=20).json()
    assert me2["tier"] == "full"


def test_revive_removed_code(admin):
    c = _code("Rev")
    assert _create(admin, c, max_uses=2).status_code == 200
    assert requests.post(f"{BASE_URL}/api/admin/promos/{c}/off", headers=_h(admin), timeout=20).status_code == 200
    assert _delete(admin, c).status_code == 200
    r = _create(admin, c.lower(), max_uses=7)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["active"] is True and d["max_uses"] == 7 and d["code"] == c.lower()
    p = _get(admin, c)
    assert p and p["active"] is True and p["max_uses"] == 7
    doc = DB.promo_codes.find_one({"code_lc": c.lower()})
    assert "deleted" not in doc and "deleted_at" not in doc
    assert DB.promo_codes.count_documents({"code_lc": c.lower()}) == 1
    # usable again
    assert _register(promo=c).status_code == 200
    # duplicate of active -> 409
    r = _create(admin, c.upper())
    assert r.status_code == 409 and r.json()["detail"] == "That promo code already exists"


def test_revive_unlimited(admin):
    c = _code("RevU")
    assert _create(admin, c, max_uses=1).status_code == 200
    assert _delete(admin, c).status_code == 200
    r = _create(admin, c)
    assert r.status_code == 200 and r.json()["max_uses"] is None


def test_krummboys_untouched(admin):
    p = _get(admin, "KrummBoys")
    assert p and p["active"] is True
