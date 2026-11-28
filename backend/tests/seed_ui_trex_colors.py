# Setup/teardown for Trex colours UI test (iteration 62): throwaway Leader (promo KrummBoys)
import os, sys, json, time, requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
STATE = "/tmp/trex_state.json"


def setup():
    u = f"test_tx{int(time.time()) % 100000}"
    pw = "TestPass123!"
    r = requests.post(f"{BASE}/api/auth/register", json={"name": "TEST_TX", "email": f"{u}@example.com", "business": "TEST_Biz", "username": u, "password": pw, "access": "leader", "promo": "KrummBoys"})
    print("register", r.status_code, r.text[:200])
    tok = r.json()["access_token"]
    json.dump({"username": u, "password": pw, "token": tok}, open(STATE, "w"))


def show():
    st = json.load(open(STATE))
    h = {"Authorization": f"Bearer {st['token']}"}
    print(json.dumps(requests.get(f"{BASE}/api/team/prices", headers=h).json(), indent=1)[:1500])
    r = requests.get(f"{BASE}/api/builds", headers=h)
    print("builds", r.status_code, json.dumps(r.json(), indent=1)[:2500])


def teardown():
    st = json.load(open(STATE))
    r = requests.post(f"{BASE}/api/auth/delete-account", headers={"Authorization": f"Bearer {st['token']}"}, json={"password": st["password"]})
    print("delete", r.status_code, r.text[:200])


{"setup": setup, "show": show, "teardown": teardown}[sys.argv[1]]()
