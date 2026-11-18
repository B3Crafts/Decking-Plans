# Password reset API tests: /api/auth/forgot (generic reply, rate limit, record creation) + /api/auth/reset (code checks, attempts, expiry, single use)
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pwdlib import PasswordHash
from pymongo import MongoClient


def _env(path, key):
    with open(path) as f:
        for line in f:
            if line.startswith(key + "="):
                return line.split("=", 1)[1].strip().strip('"')


BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or _env("/app/frontend/.env", "EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
MONGO = MongoClient(_env("/app/backend/.env", "MONGO_URL"))[_env("/app/backend/.env", "DB_NAME")]
PH = PasswordHash.recommended()
ADMIN = {"username": "bbengtson", "password": "Krummdeck"}
GENERIC = "If that account has an email on file, a reset code is on its way."
CREATED = []


def _register(prefix):
    u = f"test_{prefix}_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={
        "name": "TEST_Reset", "email": "delivered@resend.dev", "business": "", "username": u,
        "password": "oldpass1", "access": "guest"}, timeout=20)
    assert r.status_code == 200, r.text
    CREATED.append(u)
    return u


def _set_code(u, code="123456", attempts=0, expires_in=timedelta(minutes=15)):
    now = datetime.now(timezone.utc)
    MONGO.password_resets.update_one({"username": u}, {"$set": {
        "code_hash": PH.hash(code), "sent_at": now.isoformat(),
        "expires_at": (now + expires_in).isoformat(), "attempts": attempts}}, upsert=True)


def _reset(u, code, pw="newpass1"):
    return requests.post(f"{BASE_URL}/api/auth/reset", json={"username": u, "code": code, "password": pw}, timeout=20)


def _login(u, pw):
    return requests.post(f"{BASE_URL}/api/auth/login", data={"username": u, "password": pw}, timeout=20)


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for u in CREATED:
        MONGO.password_resets.delete_many({"username": u})
        MONGO.users.delete_many({"$or": [{"username": u}, {"deleted_username": u, "email": "delivered@resend.dev"}]})


@pytest.fixture(scope="module")
def mail_user():
    return _register("pr")


class TestForgot:
    def test_unknown_user_generic(self):
        u = f"test_nouser_{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": u}, timeout=20)
        assert r.status_code == 200 and r.json() == {"ok": True, "message": GENERIC}
        assert MONGO.password_resets.find_one({"username": u}) is None

    def test_admin_without_email_no_record(self):
        before = MONGO.password_resets.find_one({"username": "bbengtson"})
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": "bbengtson"}, timeout=20)
        assert r.status_code == 200 and r.json()["message"] == GENERIC
        if before is None:
            assert MONGO.password_resets.find_one({"username": "bbengtson"}) is None

    def test_real_user_case_insensitive_creates_record(self, mail_user):
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": "  " + mail_user.upper() + " "}, timeout=40)
        assert r.status_code == 200, r.text
        assert r.json()["message"] == GENERIC
        rec = MONGO.password_resets.find_one({"username": mail_user})
        assert rec is not None
        for k in ("code_hash", "sent_at", "expires_at", "attempts"):
            assert k in rec
        assert rec["attempts"] == 0
        delta = datetime.fromisoformat(rec["expires_at"]) - datetime.fromisoformat(rec["sent_at"])
        assert timedelta(minutes=14) < delta <= timedelta(minutes=15)

    def test_rate_limit_keeps_sent_at(self, mail_user):
        rec1 = MONGO.password_resets.find_one({"username": mail_user})
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": mail_user}, timeout=20)
        assert r.status_code == 200 and r.json()["message"] == GENERIC
        rec2 = MONGO.password_resets.find_one({"username": mail_user})
        assert rec2["sent_at"] == rec1["sent_at"] and rec2["code_hash"] == rec1["code_hash"]

    def test_deleted_user_no_record(self):
        u = _register("del")
        tok = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20).json()["access_token"]
        d = requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers={"Authorization": f"Bearer {tok}"}, timeout=20)
        assert d.status_code == 200
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": u}, timeout=20)
        assert r.status_code == 200 and r.json()["message"] == GENERIC
        assert MONGO.password_resets.find_one({"username": u}) is None

    def test_empty_username_422(self):
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"username": ""}, timeout=20)
        assert r.status_code == 422


class TestReset:
    def test_no_record_400(self):
        r = _reset(f"test_nouser_{uuid.uuid4().hex[:6]}", "123456")
        assert r.status_code == 400

    def test_wrong_code_increments_attempts(self, mail_user):
        _set_code(mail_user)
        r = _reset(mail_user, "000000")
        assert r.status_code == 400 and r.json()["detail"] == "Invalid or expired code"
        assert MONGO.password_resets.find_one({"username": mail_user})["attempts"] == 1

    def test_five_wrong_then_correct_rejected(self, mail_user):
        _set_code(mail_user)
        for _ in range(5):
            assert _reset(mail_user, "999999").status_code == 400
        assert MONGO.password_resets.find_one({"username": mail_user})["attempts"] == 5
        assert _reset(mail_user, "123456").status_code == 400
        assert _login(mail_user, "oldpass1").status_code == 200

    def test_expired_code_400(self, mail_user):
        _set_code(mail_user, expires_in=timedelta(minutes=-1))
        assert _reset(mail_user, "123456").status_code == 400
        assert _login(mail_user, "oldpass1").status_code == 200

    def test_short_password_422(self, mail_user):
        _set_code(mail_user)
        assert _reset(mail_user, "123456", pw="abc").status_code == 422

    def test_correct_code_resets_and_single_use(self, mail_user):
        _set_code(mail_user)
        r = _reset(mail_user.upper(), "123456", pw="newpass1")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["username"] == mail_user and len(d["access_token"]) > 20 and d["token_type"] == "bearer"
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {d['access_token']}"}, timeout=20)
        assert me.status_code == 200 and me.json()["username"] == mail_user
        assert MONGO.password_resets.find_one({"username": mail_user}) is None
        assert _login(mail_user, "oldpass1").status_code == 401
        assert _login(mail_user, "newpass1").status_code == 200
        assert _reset(mail_user, "123456", pw="another1").status_code == 400
        assert _login(mail_user, "newpass1").status_code == 200


class TestRegression:
    def test_admin_login_and_requests(self):
        r = _login(ADMIN["username"], ADMIN["password"])
        assert r.status_code == 200 and r.json()["role"] == "admin"
        tok = r.json()["access_token"]
        assert requests.get(f"{BASE_URL}/api/admin/requests", headers={"Authorization": f"Bearer {tok}"}, timeout=20).status_code == 200
        assert requests.get(f"{BASE_URL}/api/admin/users", headers={"Authorization": f"Bearer {tok}"}, timeout=20).status_code == 200
