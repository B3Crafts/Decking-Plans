# Seeds TEST_ leader + 2 members on one team with a build each for UI check; `cleanup` arg removes them
import json
import os
import sys
import uuid

import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/frontend/.env")
load_dotenv("/app/backend/.env")
API = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/") + "/api"
STATE = "/tmp/ui_team_share.json"
P = {"w": "192", "d": "144", "h": "36", "sp": "16", "js": "2x10", "bt": "wood", "rl": "none", "ft": "concrete", "ss": "none", "spos": "center", "sw": "48", "at": "1", "sh": "rect", "wp": "front-left", "ww": "96", "wd": "96"}

if len(sys.argv) > 1 and sys.argv[1] == "cleanup":
    st = json.load(open(STATE))
    m = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    print(m.builds.delete_many({"id": {"$in": st["builds"]}}).deleted_count, m.users.delete_many({"username": {"$in": st["users"]}}).deleted_count)
    sys.exit()

run = uuid.uuid4().hex[:5]
adm = requests.post(f"{API}/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}).json()["access_token"]
st = {"users": [], "builds": [], "tok": {}, "b": {}}
for key, access in (("l", "leader"), ("m1", "member"), ("m2", "member")):
    u = f"test_ui{key}_{run}"
    t = requests.post(f"{API}/auth/register", json={"name": f"TEST_{key}", "email": "delivered@resend.dev", "business": "", "username": u, "password": "secret123", "access": access}).json()["access_token"]
    requests.post(f"{API}/admin/requests/{u}/approve", headers={"Authorization": f"Bearer {adm}"})
    requests.post(f"{API}/auth/notice/ack", headers={"Authorization": f"Bearer {t}"})
    st["users"].append(u)
    st["tok"][key] = t
    st[key] = u
for key in ("m1", "m2"):
    requests.post(f"{API}/team/invite", json={"username": st[key]}, headers={"Authorization": f"Bearer {st['tok']['l']}"})
    requests.post(f"{API}/team/accept", headers={"Authorization": f"Bearer {st['tok'][key]}"})
for key in ("l", "m1", "m2"):
    b = requests.post(f"{API}/builds", json={"customer": f"TEST_{key.upper()} Build", "summary": "16x12", "params": P}, headers={"Authorization": f"Bearer {st['tok'][key]}"}).json()
    st["builds"].append(b["id"])
    st["b"][key] = b["id"]
json.dump(st, open(STATE, "w"))
print(json.dumps({k: st[k] for k in ("l", "m1", "m2", "b")}))
