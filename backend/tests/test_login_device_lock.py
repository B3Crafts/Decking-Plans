# Per-device login lockout (username+client IP), account-wide 50-limit, XFF spoof resistance, regression
import os
import re
import uuid
import concurrent.futures as cf
from datetime import datetime, timedelta, timezone
import pytest
import requests
from pymongo import MongoClient


def _base():
    url = os.environ.get("EXPO_PUBLIC_BACKEND_URL")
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
LOCAL_URL = "http://localhost:8001"  # separate "device" (no XFF)
PW = "TestPass123"
LOCK_MSG = "Too many failed attempts"
db = MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]
NAMES = []
CREATED = []


def uname(tag):
    n = f"test_dl_{tag}_{uuid.uuid4().hex[:8]}"
    NAMES.append(n)
    return n


_S = requests.Session()  # keep-alive: one TCP connection keeps one NAT egress IP (container has several)


def login(u, p, base=BASE_URL, headers=None):
    return (_S if base == BASE_URL else requests).post(f"{base}/api/auth/login", data={"username": u, "password": p}, headers=headers or {}, timeout=30)


def register(u):
    r = requests.post(f"{BASE_URL}/api/auth/register", json={
        "name": "TEST_DevLock", "email": f"{u}@example.com", "business": "TEST_", "username": u,
        "password": PW, "access": "guest"}, timeout=30)
    assert r.status_code == 200, r.text
    CREATED.append(u)
    return r.json()


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for n in NAMES:
        db.login_failures.delete_many({"_id": {"$regex": f"^{re.escape(n)}(\\|.*)?$"}})
    for u in CREATED:
        db.users.delete_one({"username": u})


class TestDeviceLock:
    def test_external_lock_sequence(self):
        u = uname("seq")
        register(u)
        codes = [login(u, "bad").status_code for _ in range(5)]
        assert codes == [401, 401, 401, 401, 429], codes
        r = login(u, "bad")
        assert r.status_code == 429 and LOCK_MSG in r.json()["detail"]
        assert login(u, PW).status_code == 429  # correct pw blocked on locked device
        keys = [d["_id"] for d in db.login_failures.find({"_id": {"$regex": f"^{u}"}})]
        print("keys:", keys)
        dev = [k for k in keys if k.count("|") == 2]  # 3-tier keys: user|ip|device
        assert len(dev) == 1, keys

    def test_xff_spoof_does_not_reset(self):
        u = uname("spoof")
        register(u)
        for _ in range(5):
            login(u, "bad")
        for spoof in ("1.2.3.4", "1.2.3.4, 5.6.7.8", "162.158.1.1", "9.9.9.9, 162.158.1.1"):
            r = login(u, "bad", headers={"X-Forwarded-For": spoof})
            assert r.status_code == 429, (spoof, r.status_code)
        assert login(u, PW, headers={"X-Forwarded-For": "1.2.3.4"}).status_code == 429
        devs = [d["_id"] for d in db.login_failures.find({"_id": {"$regex": f"^{u}\\|[^|]+\\|"}})]
        print("device keys after spoofing:", devs)
        assert len(devs) == 1, devs

    def test_other_device_not_locked(self):
        u = uname("dev2")
        register(u)
        for _ in range(5):
            login(u, "bad")
        assert login(u, PW).status_code == 429
        r = login(u, "bad", base=LOCAL_URL)
        assert r.status_code == 401, r.text
        r = login(u, PW, base=LOCAL_URL)
        assert r.status_code == 200 and r.json()["username"] == u
        # external still locked after local success
        assert login(u, PW).status_code == 429

    def test_account_wide_limit(self):
        u = uname("acct")
        register(u)
        now = datetime.now(timezone.utc)
        db.login_failures.update_one({"_id": u}, {"$set": {"count": 50, "lock_until": now + timedelta(minutes=15),
                                                            "expires_at": now + timedelta(minutes=15)}}, upsert=True)
        assert login(u, PW, base=LOCAL_URL).status_code == 429
        assert login(u, PW).status_code == 429
        db.login_failures.delete_one({"_id": u})
        assert login(u, PW, base=LOCAL_URL).status_code == 200

    def test_account_wide_counter_reaches_50(self):
        # 49 failures stored, one more from a fresh device -> lock for everyone
        u = uname("acct49")
        register(u)
        now = datetime.now(timezone.utc)
        db.login_failures.update_one({"_id": u}, {"$set": {"count": 49, "expires_at": now + timedelta(minutes=15)}}, upsert=True)
        r = login(u, "bad", base=LOCAL_URL)
        print("50th wrong:", r.status_code)
        assert r.status_code == 429
        assert login(u, PW).status_code == 429  # other device also locked

    def test_success_clears_device_counter(self):
        u = uname("clr")
        register(u)
        assert [login(u, "bad").status_code for _ in range(3)] == [401, 401, 401]
        r = login(u, PW)
        assert r.status_code == 200 and r.json()["username"] == u
        assert db.login_failures.count_documents({"_id": {"$regex": f"^{u}\\|[^|]+\\|"}}) == 0
        codes = [login(u, "bad").status_code for _ in range(4)]
        assert codes == [401, 401, 401, 401], codes
        acct = db.login_failures.find_one({"_id": u})
        print("account counter after 3 bad + ok + 4 bad:", acct and acct["count"])

    def test_unknown_username_same(self):
        u = uname("ghost")
        codes = [login(u, "bad").status_code for _ in range(5)]
        assert codes == [401, 401, 401, 401, 429], codes
        assert login(u, "x").status_code == 429
        assert login(u, "bad", base=LOCAL_URL).status_code == 401

    def test_parallel_burst(self):
        u = uname("race")
        register(u)
        with cf.ThreadPoolExecutor(max_workers=30) as ex:
            codes = list(ex.map(lambda i: login(u, f"bad{i}").status_code, range(30)))
        print(f"burst: 401={codes.count(401)} 429={codes.count(429)} other={[c for c in codes if c not in (401, 429)]}")
        # NOTE: this test container egresses via several NAT IPs (34.170.12.145 / 35.193.209.116 / 35.225.230.28),
        # so a burst spreads over up to 3 genuine "devices". Assert the limit per device key instead of globally.
        devs = list(db.login_failures.find({"_id": {"$regex": f"^{u}\\|[^|]+\\|"}}))
        print("device keys:", [(d["_id"].split("|")[1], d["count"], bool(d.get("lock_until"))) for d in devs])
        assert codes.count(401) + codes.count(429) == 30
        assert codes.count(401) <= 4 * len(devs), (codes.count(401), len(devs))
        assert all(d.get("lock_until") for d in devs if d["count"] >= 5)

    def test_parallel_burst_with_correct_pw(self):
        u = uname("race2")
        register(u)
        pws = [f"bad{i}" for i in range(30)]
        pws[20] = PW
        with cf.ThreadPoolExecutor(max_workers=30) as ex:
            res = list(ex.map(lambda p: (p, login(u, p).status_code), pws))
        ok = [c for p, c in res if p == PW]
        n401 = sum(1 for p, c in res if c == 401)
        devs = db.login_failures.count_documents({"_id": {"$regex": f"^{u}\\|[^|]+\\|"}})
        print("correct pw result:", ok, "wrong 401s:", n401, "device keys:", devs)
        assert n401 <= 4 * max(devs, 1)


class TestRegression:
    def test_register_login_me(self):
        u = uname("reg")
        tok = register(u)["access_token"]
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {tok}"}, timeout=30)
        assert me.status_code == 200 and me.json()["username"] == u
        r = login(u, PW)
        assert r.status_code == 200 and r.json()["tier"] == "guest"

    def test_admin_login(self):
        pw = os.environ.get("ADMIN_PASSWORD")
        if not pw:
            pytest.skip("ADMIN_PASSWORD not in env")
        r = login("bbengtson", pw)
        assert r.status_code == 200 and r.json()["role"] == "admin"
