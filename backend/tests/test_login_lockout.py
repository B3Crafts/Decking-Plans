# Brute-force guard tests: login lockout (login_failures) + forgot-password per-hour cap (forgot_counts)
import os
import uuid
import concurrent.futures as cf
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
            if line.startswith(key + "="):
                return line.split("=", 1)[1].strip().strip('"')


BASE_URL = _base()
ADMIN = {"username": "bbengtson", "password": "Krummdeck"}
LOCK_MSG = "Too many failed attempts"
db = MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]

CREATED_USERS = []
TOUCHED_KEYS = []


def uname(tag):
    n = f"test_lk_{tag}_{uuid.uuid4().hex[:8]}"
    TOUCHED_KEYS.append(n)
    return n


def login(u, p):
    return requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": p}, timeout=30)


def register(u, pw="TestPass123"):
    r = requests.post(f"{BASE_URL}/api/auth/register", json={
        "name": "TEST_Lockout", "email": f"{u}@example.com", "business": "TEST_", "username": u,
        "password": pw, "access": "guest"}, timeout=30)
    assert r.status_code == 200, r.text
    CREATED_USERS.append(u)
    return r.json()


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for k in TOUCHED_KEYS:
        db.login_failures.delete_one({"_id": k})
        db.forgot_counts.delete_one({"_id": k})
        db.password_resets.delete_one({"username": k})
    for u in CREATED_USERS:
        db.users.delete_one({"username": u})


class TestLoginLockout:
    def test_existing_user_lock_sequence(self):
        u = uname("ex")
        register(u)
        codes = [login(u, "wrongpass").status_code for _ in range(5)]
        assert codes == [401, 401, 401, 401, 429], codes
        r = login(u, "wrongpass")
        assert r.status_code == 429 and LOCK_MSG in r.json()["detail"]
        # correct password still blocked while locked
        r = login(u, "TestPass123")
        assert r.status_code == 429, r.text
        rec = db.login_failures.find_one({"_id": u})
        assert rec and rec["count"] == 5 and rec.get("lock_until")

    def test_401_detail(self):
        u = uname("det")
        r = login(u, "x")
        assert r.status_code == 401
        assert r.json()["detail"] == "Incorrect username or password"

    def test_nonexistent_user_same_sequence(self):
        u = uname("ghost")
        codes = [login(u, "wrongpass").status_code for _ in range(5)]
        assert codes == [401, 401, 401, 401, 429], codes
        assert login(u, "whatever").status_code == 429

    def test_success_clears_counter(self):
        u = uname("clr")
        register(u)
        assert [login(u, "bad").status_code for _ in range(3)] == [401, 401, 401]
        r = login(u, "TestPass123")
        assert r.status_code == 200 and r.json()["username"] == u
        assert db.login_failures.find_one({"_id": u}) is None
        codes = [login(u, "bad").status_code for _ in range(4)]
        assert codes == [401, 401, 401, 401], codes

    def test_key_case_insensitive_trimmed(self):
        u = uname("case")
        variants = [f" {u.upper()} ", u, u.upper(), f"  {u}", u.capitalize()]
        codes = [login(v, "bad").status_code for v in variants]
        assert codes == [401, 401, 401, 401, 429], codes
        assert login(u, "bad").status_code == 429
        assert db.login_failures.find_one({"_id": u})["count"] == 5

    def test_lock_expiry_reset(self):
        # simulate expiry by back-dating the record; login should then work again
        from datetime import datetime, timedelta, timezone
        u = uname("exp")
        register(u)
        for _ in range(5):
            login(u, "bad")
        assert login(u, "TestPass123").status_code == 429
        past = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.login_failures.update_one({"_id": u}, {"$set": {"lock_until": past, "expires_at": past}})
        assert login(u, "TestPass123").status_code == 200

    def test_parallel_burst_bypass(self):
        # Race: many parallel guesses before lock is set. Report how many got verified (401) vs locked (429)
        u = uname("race")
        with cf.ThreadPoolExecutor(max_workers=30) as ex:
            codes = list(ex.map(lambda i: login(u, f"bad{i}").status_code, range(30)))
        n401 = codes.count(401)
        print(f"parallel burst codes: 401={n401} 429={codes.count(429)} other={[c for c in codes if c not in (401, 429)]}")
        rec = db.login_failures.find_one({"_id": u})
        print(f"stored count={rec['count'] if rec else None}")
        assert n401 <= 4, f"{n401} wrong guesses were evaluated (>4) in a parallel burst — lockout race"


class TestForgotCap:
    def test_forgot_generic_and_capped(self):
        u = uname("fg")
        register(u)
        replies = []
        for _ in range(7):
            r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": u}, timeout=30)
            assert r.status_code == 200
            replies.append(r.json())
        assert all(x == replies[0] for x in replies)
        assert replies[0]["ok"] is True
        assert db.forgot_counts.find_one({"_id": u})["count"] == 7

    def test_forgot_nonexistent_same_reply(self):
        u = uname("fgn")
        r1 = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": u}, timeout=30)
        assert r1.status_code == 200
        assert r1.json()["message"].startswith("If that account has an email on file")

    def test_forgot_case_shared(self):
        u = uname("fgc")
        for v in [u.upper(), f" {u} "]:
            assert requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": v}, timeout=30).status_code == 200
        assert db.forgot_counts.find_one({"_id": u})["count"] == 2


class TestRegression:
    def test_register_login_me(self):
        u = uname("reg")
        tok = register(u)["access_token"]
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {tok}"}, timeout=30)
        assert r.status_code == 200 and r.json()["username"] == u
        r = login(u, "TestPass123")
        assert r.status_code == 200
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}, timeout=30)
        assert me.json()["username"] == u

    def test_admin_login_once(self):
        r = login(ADMIN["username"], ADMIN["password"])
        assert r.status_code == 200 and r.json()["role"] == "admin"
