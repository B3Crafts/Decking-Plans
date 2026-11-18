# Probe: concurrent sign-ups against a max_uses=1 promo code (TOCTOU check). Cleans up its own data.
import uuid
import requests
from concurrent.futures import ThreadPoolExecutor


def _env(path, key):
    for line in open(path):
        if line.startswith(f"{key}="):
            return line.split("=", 1)[1].strip().strip('"')


BASE = _env("/app/frontend/.env", "EXPO_PUBLIC_BACKEND_URL").rstrip("/")
tok = requests.post(f"{BASE}/api/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}, timeout=20).json()["access_token"]
H = {"Authorization": f"Bearer {tok}"}
code = f"TEST_Race{uuid.uuid4().hex[:6]}"
print("create", requests.post(f"{BASE}/api/admin/promos", json={"code": code, "max_uses": 1}, headers=H, timeout=20).status_code)


def reg(_):
    u = f"test_race_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{BASE}/api/auth/register", json={"name": "TEST_Race", "email": f"{u}@example.com", "business": "", "username": u,
                                                         "password": "secret123", "access": "leader", "promo": code}, timeout=30)
    return u, r.status_code


with ThreadPoolExecutor(10) as ex:
    res = list(ex.map(reg, range(10)))
ok = [u for u, s in res if s == 200]
print("statuses", [s for _, s in res])
p = next(p for p in requests.get(f"{BASE}/api/admin/promos", headers=H, timeout=20).json() if p["code"] == code)
print(f"successful={len(ok)} uses={p['uses']} max={p['max_uses']} -> {'OVER LIMIT' if p['uses'] > p['max_uses'] else 'OK'}")
# soft-delete one user: does the slot free up?
if ok:
    print("delete", requests.delete(f"{BASE}/api/admin/users/{ok[0]}", headers=H, timeout=20).status_code)
    p = next(p for p in requests.get(f"{BASE}/api/admin/promos", headers=H, timeout=20).json() if p["code"] == code)
    print("uses after soft-delete of 1:", p["uses"], "recent:", p["recent"])
for u in ok[1:]:
    requests.delete(f"{BASE}/api/admin/users/{u}", headers=H, timeout=20)
print("off", requests.post(f"{BASE}/api/admin/promos/{code}/off", headers=H, timeout=20).status_code)
