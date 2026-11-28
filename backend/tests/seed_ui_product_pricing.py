# Setup/teardown for product-merged pricing UI test (iteration 61): throwaway Leader + legacy-key prices
import os, sys, json, time, requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
STATE = "/tmp/prod_pricing_state.json"


def setup():
    u = f"test_pp{int(time.time()) % 100000}"
    pw = "TestPass123!"
    r = requests.post(f"{BASE}/api/auth/register", json={"name": "TEST_PP", "email": f"{u}@example.com", "business": "TEST_Biz", "username": u, "password": pw, "access": "leader", "promo": "KrummBoys"})
    print("register", r.status_code, r.text[:200])
    tok = r.json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}
    legacy = {"Rim joists|2x8 x 16'": 20, "Ledger board|2x8 x 16'": 25, 'Deck screws|2-1/2" exterior screws': 40}
    r = requests.put(f"{BASE}/api/team/prices", headers=h, json={"prices": legacy, "dealer_markup": 0, "customer_markup": 0})
    print("put prices", r.status_code, r.text[:300])
    r = requests.get(f"{BASE}/api/team/prices", headers=h)
    print("get prices", r.status_code, r.text[:300])
    json.dump({"username": u, "password": pw, "token": tok}, open(STATE, "w"))


def show():
    st = json.load(open(STATE))
    r = requests.get(f"{BASE}/api/team/prices", headers={"Authorization": f"Bearer {st['token']}"})
    print(json.dumps(r.json(), indent=1))


def teardown():
    st = json.load(open(STATE))
    r = requests.post(f"{BASE}/api/auth/delete-account", headers={"Authorization": f"Bearer {st['token']}"}, json={"password": st["password"]})
    print("delete", r.status_code, r.text[:200])


{"setup": setup, "show": show, "teardown": teardown}[sys.argv[1]]()
