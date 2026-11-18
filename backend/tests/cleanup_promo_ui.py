# Verify promo UI-created accounts vs admin requests, then delete exactly those test users (by username)
import sys
import requests
from pymongo import MongoClient


def env(path, key):
    for line in open(path):
        if line.startswith(f"{key}="):
            return line.split("=", 1)[1].strip().strip('"')


BASE = env("/app/frontend/.env", "EXPO_PUBLIC_BACKEND_URL").rstrip("/")
db = MongoClient(env("/app/backend/.env", "MONGO_URL"))[env("/app/backend/.env", "DB_NAME")]
users, wrong = sys.argv[1].split(","), sys.argv[2]
tok = requests.post(f"{BASE}/api/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}, timeout=20).json()["access_token"]
pending = {x["username"] for x in requests.get(f"{BASE}/api/admin/requests", headers={"Authorization": f"Bearer {tok}"}, timeout=20).json()}
for u in users:
    d = db.users.find_one({"username": u}, {"_id": 0, "tier": 1, "level": 1, "access_request": 1, "promo": 1})
    print(u, d, "in_requests=", u in pending)
print("wrong-code account exists:", db.users.find_one({"username": wrong}) is not None)
print("deleted:", db.users.delete_many({"username": {"$in": users}}).deleted_count)
