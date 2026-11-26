# Shared Wi-Fi fairness: 3-tier login lockout (user|ip|device 5, user|ip 20, user 50) via X-Device-Id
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
LOCAL_URL = "http://localhost:8001"  # different "network" (no XFF)
PW = "TestPass123"
LOCK_MSG = "Too many failed attempts"
db = MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]
NAMES, CREATED = [], []
_S = requests.Session()  # keep-alive -> stable NAT egress IP


def uname(tag):
    n = f"test_wf_{tag}_{uuid.uuid4().hex[:8]}"
    NAMES.append(n)
    return n


def dev():
    return uuid.uuid4().hex


def login(u, p, device=None, base=BASE_URL, extra=None):
    h = dict(extra or {})
    if device is not None:
        h["X-Device-Id"] = device
    return (_S if base == BASE_URL else requests).post(
        f"{base}/api/auth/login", data={"username": u, "password": p}, headers=h, timeout=30)


def register(u):
    r = requests.post(f"{BASE_URL}/api/auth/register", json={
        "name": "TEST_WiFi", "email": f"{u}@example.com", "business": "TEST_", "username": u,
        "password": PW, "access": "guest"}, timeout=30)
    assert r.status_code == 200, r.text
    CREATED.append(u)


def keys(u):
    return {d["_id"]: d for d in db.login_failures.find({"_id": {"$regex": f"^{re.escape(u)}(\\|.*)?$"}})}


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for n in NAMES:
        db.login_failures.delete_many({"_id": {"$regex": f"^{re.escape(n)}(\\|.*)?$"}})
    for u in CREATED:
        db.users.delete_one({"username": u})


class TestDeviceTier:
    def test_device_a_locked_device_b_same_wifi_ok(self):
        u = uname("ab")
        register(u)
        a, b = dev(), dev()
        codes = [login(u, "bad", a).status_code for _ in range(5)]
        assert codes == [401, 401, 401, 401, 429], codes
        r = login(u, PW, a)
        assert r.status_code == 429 and LOCK_MSG in r.json()["detail"]
        # co-worker on same Wi-Fi, different install
        assert login(u, "bad", b).status_code == 401
        r = login(u, PW, b)
        assert r.status_code == 200 and r.json()["username"] == u
        # A still locked after B's success
        assert login(u, PW, a).status_code == 429
        k = keys(u)
        print("keys:", {i: (d["count"], bool(d.get("lock_until"))) for i, d in k.items()})
        assert any(i.endswith("|" + a) and d.get("lock_until") for i, d in k.items())
        assert not any(i.endswith("|" + b) for i in k)  # B's counter cleared on success

    def test_invalid_or_missing_device_id_share_dash_bucket(self):
        u = uname("dash")
        register(u)
        variants = [None, "short", "bad!chars__ok", "x" * 65, "abc def ghij"]
        codes = [login(u, "bad", v).status_code for v in variants]
        assert codes == [401, 401, 401, 401, 429], codes
        k = keys(u)
        devk = [i for i in k if i.count("|") == 2]
        print("device keys:", devk)
        assert len(devk) == 1 and devk[0].endswith("|-"), devk
        # a valid id is a fresh device
        assert login(u, PW, dev()).status_code == 200

    def test_valid_id_boundaries(self):
        u = uname("bnd")
        register(u)
        for d in ("a" * 8, "A-b-C-1234", "z" * 64):
            assert login(u, "bad", d).status_code == 401
        devk = sorted(i.split("|")[2] for i in keys(u) if i.count("|") == 2)
        assert devk == sorted(["a" * 8, "A-b-C-1234", "z" * 64]), devk

    def test_success_clears_device_decrements_wider(self):
        u = uname("clr")
        register(u)
        a = dev()
        assert [login(u, "bad", a).status_code for _ in range(3)] == [401, 401, 401]
        net_before = [d["count"] for i, d in keys(u).items() if i.count("|") == 1]
        assert login(u, PW, a).status_code == 200
        k = keys(u)
        print("after success:", {i: d["count"] for i, d in k.items()})
        assert not any(i.endswith("|" + a) for i in k)
        net = [d["count"] for i, d in k.items() if i.count("|") == 1]
        assert net == net_before and k[u]["count"] == 3
        assert [login(u, "bad", a).status_code for _ in range(4)] == [401] * 4

    def test_mixed_case_username_same_buckets(self):
        u = uname("case")
        register(u)
        a = dev()
        codes = [login(v, "bad", a).status_code for v in (u.upper(), u, " " + u.title() + " ", u.upper(), u)]
        assert codes == [401, 401, 401, 401, 429], codes
        assert all(i.startswith(u) for i in keys(u))


class TestNetworkTier:
    def test_device_rotation_locks_username_on_network_only(self):
        u = uname("rot")
        register(u)
        codes = [login(u, "bad", dev()).status_code for _ in range(20)]
        print("rotation codes:", codes)
        assert codes[:19] == [401] * 19 and codes[19] == 429, codes
        # fresh device, same network, correct pw -> locked
        r = login(u, PW, dev())
        assert r.status_code == 429 and LOCK_MSG in r.json()["detail"]
        net = [d for i, d in keys(u).items() if i.count("|") == 1]
        assert len(net) == 1 and net[0].get("lock_until"), net
        # different network still fine
        assert login(u, PW, dev(), base=LOCAL_URL).status_code == 200

    def test_four_per_device_x5_hits_network_lock(self):
        u = uname("4x5")
        register(u)
        codes = []
        for _ in range(5):
            d = dev()
            codes += [login(u, "bad", d).status_code for _ in range(4)]
        print("4x5 codes:", codes)
        assert codes[:19] == [401] * 19 and codes[19] == 429, codes

    def test_network_lock_does_not_affect_other_users(self):
        victim, other = uname("v"), uname("o")
        register(victim)
        register(other)
        for _ in range(20):
            login(victim, "bad", dev())
        assert login(victim, PW, dev()).status_code == 429
        assert login(other, PW, dev()).status_code == 200  # co-worker, same Wi-Fi, other account

    def test_seeded_network_lock_blocks_all_devices(self):
        u = uname("seednet")
        register(u)
        assert login(u, PW, dev()).status_code == 200  # learn our network key
        netk = [i for i in keys(u) if i.count("|") == 1]
        assert netk, keys(u)
        now = datetime.now(timezone.utc)
        db.login_failures.update_one({"_id": netk[0]}, {"$set": {"count": 20, "lock_until": now + timedelta(minutes=15),
                                                                  "expires_at": now + timedelta(minutes=15)}})
        assert login(u, PW, dev()).status_code == 429
        assert login(u, PW).status_code == 429
        assert login(u, PW, base=LOCAL_URL).status_code == 200
        db.login_failures.delete_one({"_id": netk[0]})
        assert login(u, PW, dev()).status_code == 200


class TestAccountTier:
    def test_account_50_locks_everywhere(self):
        u = uname("acct")
        register(u)
        now = datetime.now(timezone.utc)
        db.login_failures.update_one({"_id": u}, {"$set": {"count": 49, "expires_at": now + timedelta(minutes=15)}}, upsert=True)
        assert login(u, "bad", dev(), base=LOCAL_URL).status_code == 429
        assert login(u, PW, dev()).status_code == 429
        assert login(u, PW, dev(), base=LOCAL_URL).status_code == 429
        assert keys(u)[u].get("lock_until")


class TestConcurrency:
    def test_same_device_burst(self):
        u = uname("burst")
        register(u)
        d = dev()
        with cf.ThreadPoolExecutor(max_workers=25) as ex:
            codes = list(ex.map(lambda i: login(u, f"bad{i}", d, base=LOCAL_URL).status_code, range(25)))
        print("burst:", codes.count(401), codes.count(429))
        assert codes.count(401) <= 4 and codes.count(401) + codes.count(429) == 25

    def test_rotating_burst_network_limit(self):
        u = uname("rburst")
        register(u)
        with cf.ThreadPoolExecutor(max_workers=40) as ex:
            codes = list(ex.map(lambda i: login(u, f"bad{i}", dev(), base=LOCAL_URL).status_code, range(40)))
        print("rotating burst:", codes.count(401), codes.count(429))
        assert codes.count(401) <= 19 and codes.count(401) + codes.count(429) == 40


class TestCorsAndRegression:
    def test_cors_preflight_allows_device_header(self):
        r = requests.options(f"{BASE_URL}/api/auth/login", headers={
            "Origin": "https://example.com", "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-device-id"}, timeout=30)
        print(r.status_code, r.headers.get("access-control-allow-headers"))
        assert r.status_code == 200
        assert "x-device-id" in r.headers.get("access-control-allow-headers", "").lower()

    def test_admin_login(self):
        pw = os.environ.get("ADMIN_PASSWORD")
        if not pw:
            pytest.skip("ADMIN_PASSWORD not in env")
        r = login("bbengtson", pw, dev())
        assert r.status_code == 200 and r.json()["role"] == "admin"
