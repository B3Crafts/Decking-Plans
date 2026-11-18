# Probe: revived code counts users from before removal toward new limit; cleans env-seed throwaway code
import uuid
import requests
from pymongo import MongoClient


def _env(path, key):
    for line in open(path):
        if line.startswith(f"{key}="):
            return line.split("=", 1)[1].strip().strip('"')


B = _env("/app/frontend/.env", "EXPO_PUBLIC_BACKEND_URL").rstrip("/")
DB = MongoClient(_env("/app/backend/.env", "MONGO_URL"))[_env("/app/backend/.env", "DB_NAME")]
env_code = open("/tmp/envcode").read().strip()
print("env-seed doc removed:", DB.promo_codes.delete_one({"code_lc": env_code.lower()}).deleted_count)

t = requests.post(f"{B}/api/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}).json()["access_token"]
h = {"Authorization": f"Bearer {t}"}
c = f"TEST_RevUse{uuid.uuid4().hex[:6]}"
users = []
print("create", requests.post(f"{B}/api/admin/promos", headers=h, json={"code": c}).status_code)
u = f"test_pd_{uuid.uuid4().hex[:8]}"
r = requests.post(f"{B}/api/auth/register", json={"name": "T", "email": f"{u}@example.com", "business": "", "username": u, "password": "secret123", "access": "leader", "promo": c})
print("signup", r.status_code); users.append(u)
print("delete", requests.delete(f"{B}/api/admin/promos/{c}", headers=h).status_code)
r = requests.post(f"{B}/api/admin/promos", headers=h, json={"code": c, "max_uses": 1})
print("revive limit 1 ->", r.status_code, r.json())
u2 = f"test_pd_{uuid.uuid4().hex[:8]}"
r = requests.post(f"{B}/api/auth/register", json={"name": "T", "email": f"{u2}@example.com", "business": "", "username": u2, "password": "secret123", "access": "leader", "promo": c})
print("signup after revive limit 1:", r.status_code, r.text[:100])
if r.status_code == 200:
    users.append(u2)
for x in users:
    requests.delete(f"{B}/api/admin/users/{x}", headers=h)
DB.promo_codes.delete_one({"code_lc": c.lower()})
# leftover TEST_ codes (info only)
print("TEST_ codes in list:", len([p for p in requests.get(f"{B}/api/admin/promos", headers=h).json() if p["code"].upper().startswith("TEST_")]))
