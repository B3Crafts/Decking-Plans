# Probe: parallel burst of wrong guesses with the correct password late in the burst — does it get 200 despite >5 failures?
import uuid, sys, concurrent.futures as cf
import requests
sys.path.insert(0, "/app/backend/tests")
from test_login_lockout import BASE_URL, db, login

u = f"test_lk_probe_{uuid.uuid4().hex[:8]}"
r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_", "email": f"{u}@example.com", "business": "TEST_",
                  "username": u, "password": "TestPass123", "access": "guest"}, timeout=30)
assert r.status_code == 200
try:
    IDX = int(sys.argv[1]) if len(sys.argv) > 1 else 25
    pw = [f"bad{i}" for i in range(40)]
    pw[IDX] = "TestPass123"
    with cf.ThreadPoolExecutor(max_workers=40) as ex:
        codes = list(ex.map(lambda p: (p, login(u, p).status_code), pw))
    print("correct-password result:", [c for p, c in codes if p == "TestPass123"])
    print("wrong 401s:", sum(1 for p, c in codes if c == 401 and p != "TestPass123"), "429s:", sum(1 for _, c in codes if c == 429))
    rec = db.login_failures.find_one({"_id": u})
    print("stored failure count (guesses actually verified):", rec and rec["count"])
finally:
    db.login_failures.delete_one({"_id": u})
    db.users.delete_one({"username": u})
