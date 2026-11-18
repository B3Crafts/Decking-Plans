# Edge probes: soft-deleted leader's builds inherited by a re-registered same username; invite steal
import os, uuid, requests
from dotenv import load_dotenv
from pymongo import MongoClient
load_dotenv("/app/frontend/.env"); load_dotenv("/app/backend/.env")
API = (os.environ.get("EXPO_BACKEND_URL") or os.environ["EXPO_PUBLIC_BACKEND_URL"]).rstrip("/") + "/api"
R = uuid.uuid4().hex[:6]
m = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
created = []
adm = requests.post(f"{API}/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}).json()["access_token"]
A = {"Authorization": f"Bearer {adm}"}
def reg(access, u):
    created.append(u)
    r = requests.post(f"{API}/auth/register", json={"name": "TEST_x", "email": "delivered@resend.dev", "username": u, "password": "secret123", "access": access})
    requests.post(f"{API}/admin/requests/{u}/approve", headers=A)
    return {"Authorization": "Bearer " + r.json()["access_token"]}
try:
    u = f"test_del_{R}"
    h = reg("leader", u)
    b = requests.post(f"{API}/builds", json={"customer": "TEST_secret", "params": {}}, headers=h).json()
    print("delete user:", requests.delete(f"{API}/admin/users/{u}", headers=A).status_code)
    h2 = reg("leader", u)
    ids = [x["id"] for x in requests.get(f"{API}/builds", headers=h2).json()]
    print("NEW ACCOUNT SEES OLD BUILD (bug if True):", b["id"] in ids)
    # invite steal
    l1 = reg("leader", f"test_l1_{R}"); l2 = reg("leader", f"test_l2_{R}"); mb = reg("member", f"test_m_{R}")
    requests.post(f"{API}/team/invite", json={"username": f"test_m_{R}"}, headers=l1)
    r = requests.post(f"{API}/team/invite", json={"username": f"test_m_{R}"}, headers=l2)
    print("second leader invite over pending:", r.status_code, "l1 invites now:", requests.get(f"{API}/team", headers=l1).json()["invites"])
    # revoke member while on team -> link persists?
    requests.post(f"{API}/team/accept", headers=mb)
    requests.post(f"{API}/admin/users/test_m_{R}/revoke", headers=A)
    print("leader still lists revoked member:", requests.get(f"{API}/team", headers=l2).json()["members"])
    print("revoked member /builds:", requests.get(f"{API}/builds", headers=mb).status_code)
finally:
    m.builds.delete_many({"owner": {"$in": created}})
    m.users.delete_many({"username": {"$in": created}})
    m.users.delete_many({"deleted_username": {"$in": created}})
    print("cleanup done")
