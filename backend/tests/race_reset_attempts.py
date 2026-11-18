# Manual probe: concurrent wrong-code guesses vs RESET_MAX_ATTEMPTS (not part of pytest suite)
import concurrent.futures as cf
import sys
import uuid

sys.path.insert(0, "/app/backend/tests")
import requests
from test_password_reset import BASE_URL, MONGO, _set_code

u = f"test_race_{uuid.uuid4().hex[:6]}"
r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_Race", "email": "delivered@resend.dev", "business": "", "username": u, "password": "oldpass1", "access": "guest"}, timeout=20)
assert r.status_code == 200
_set_code(u, "123456")
codes = [f"{i:06d}" for i in range(200000, 200030)]
with cf.ThreadPoolExecutor(30) as ex:
    res = list(ex.map(lambda c: requests.post(f"{BASE_URL}/api/auth/reset", json={"username": u, "code": c, "password": "newpass1"}, timeout=60).status_code, codes))
rec = MONGO.password_resets.find_one({"username": u})
print("statuses:", set(res), "attempts recorded:", rec["attempts"], "(guesses verified ~= attempts; max allowed 5)")
MONGO.password_resets.delete_many({"username": u})
MONGO.users.delete_many({"username": u})
