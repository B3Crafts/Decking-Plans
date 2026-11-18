# Startup migration: users left "pending" from the old admin-approval flow become approved/full on backend boot
import os
import subprocess
import time
import uuid
from datetime import datetime, timezone

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")


def _base():
    url = os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")
    if not url:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    url = line.split("=", 1)[1].strip().strip('"')
    return url.rstrip("/")


BASE_URL = _base()
ADMIN = {"username": "bbengtson", "password": "Krummdeck"}


@pytest.fixture(scope="module")
def db():
    return MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


def _wait_up():
    for _ in range(40):
        try:
            if requests.get(f"{BASE_URL}/api/", timeout=5).status_code == 200:
                return
        except requests.RequestException:
            pass
        time.sleep(1)
    pytest.fail("backend did not come back after restart")


def test_pending_users_converted_on_startup(db):
    active = f"test_mig_{uuid.uuid4().hex[:6]}"
    deleted = f"test_migdel_{uuid.uuid4().hex[:6]}"
    now = datetime.now(timezone.utc).isoformat()
    base = {"role": "user", "tier": "guest", "access_request": "pending", "level": "member", "name": "TEST_Mig",
            "email": "test_mig@example.com", "business": "", "created_at": now, "uid": uuid.uuid4().hex, "password_hash": "x"}
    db.users.insert_one({**base, "username": active, "disabled": False})
    db.users.insert_one({**base, "username": deleted, "uid": uuid.uuid4().hex, "disabled": True, "deleted": True})
    try:
        subprocess.run(["sudo", "supervisorctl", "restart", "backend"], check=True, capture_output=True, timeout=60)
        _wait_up()
        a = db.users.find_one({"username": active})
        assert a["tier"] == "full" and a["access_request"] == "approved" and a["level"] == "member"
        d = db.users.find_one({"username": deleted})
        assert d["access_request"] == "pending" and d["tier"] == "guest"  # deleted/disabled records left alone
        tok = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20).json()["access_token"]
        reqs = requests.get(f"{BASE_URL}/api/admin/requests", headers={"Authorization": f"Bearer {tok}"}, timeout=20).json()
        assert active not in [x["username"] for x in reqs]
    finally:
        db.users.delete_one({"username": active, "name": "TEST_Mig"})
        db.users.delete_one({"username": deleted, "name": "TEST_Mig"})
