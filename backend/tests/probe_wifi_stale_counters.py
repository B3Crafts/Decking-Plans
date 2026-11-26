# Probe: attempts blocked by a wider tier still bump narrower tier counters -> device stays locked after wider lock lifts
import re, uuid
from datetime import datetime, timedelta, timezone
import requests
from pymongo import MongoClient

env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l)
db = MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]
L = "http://localhost:8001"
u = f"test_wf_stale_{uuid.uuid4().hex[:8]}"
PW = "TestPass123"
r = requests.post(f"{L}/api/auth/register", json={"name": "TEST_", "email": f"{u}@example.com", "business": "TEST_",
                                                  "username": u, "password": PW, "access": "guest"})
assert r.status_code == 200, r.text
d = uuid.uuid4().hex
now = datetime.now(timezone.utc)
try:
    db.login_failures.update_one({"_id": u}, {"$set": {"count": 50, "lock_until": now + timedelta(minutes=15),
                                                     "expires_at": now + timedelta(minutes=15)}}, upsert=True)
    codes = [requests.post(f"{L}/api/auth/login", data={"username": u, "password": PW}, headers={"X-Device-Id": d}).status_code for _ in range(6)]
    print("correct pw while account-locked:", codes)
    print("docs:", {x["_id"].split("|", 1)[-1] if "|" in x["_id"] else "acct": x["count"] for x in db.login_failures.find({"_id": {"$regex": f"^{u}"}})})
    db.login_failures.delete_one({"_id": u})  # account lock lifted (simulating expiry)
    r = requests.post(f"{L}/api/auth/login", data={"username": u, "password": PW}, headers={"X-Device-Id": d})
    print("same device, correct pw after account lock lifted:", r.status_code)
    r = requests.post(f"{L}/api/auth/login", data={"username": u, "password": PW}, headers={"X-Device-Id": uuid.uuid4().hex})
    print("new device, correct pw after account lock lifted:", r.status_code)
finally:
    db.login_failures.delete_many({"_id": {"$regex": f"^{re.escape(u)}(\\|.*)?$"}})
    db.users.delete_one({"username": u})
