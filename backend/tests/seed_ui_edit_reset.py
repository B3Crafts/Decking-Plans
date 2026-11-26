# Seed / cleanup a TEST_ saved build for the "New build resets form" UI test (index.tsx startNewBuild).
import os, sys, json, requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
tok = requests.post(f"{BASE}/api/auth/login", data={"username": "bbengtson", "password": os.environ["ADMIN_PASSWORD"]},
                    headers={"X-Device-Id": "t1testagentdevice0001"}).json()["access_token"]
H = {"Authorization": f"Bearer {tok}"}

if sys.argv[1] == "list":
    for b in requests.get(f"{BASE}/api/builds", headers=H).json()[:3]:
        print(json.dumps(b)[:800])
elif sys.argv[1] == "create":
    params = json.loads(sys.argv[2])
    r = requests.post(f"{BASE}/api/builds", headers=H, json={"customer": "TEST_ResetEdit", "summary": "TEST build", "params": params})
    print(r.status_code, r.json().get("id"))
elif sys.argv[1] == "delete":
    r = requests.delete(f"{BASE}/api/builds/{sys.argv[2]}", headers=H)
    print(r.status_code, r.text[:200])
