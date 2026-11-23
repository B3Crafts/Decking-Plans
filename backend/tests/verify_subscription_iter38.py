# Subscription verification (iteration 38): fee_exempt on /auth/me + RevenueCat identity deckit_<uid> entitlement, then cleanup of UI-created users
import os
import sys
import requests

BASE = None
with open("/app/frontend/.env") as f:
    for line in f:
        if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
            BASE = line.split("=", 1)[1].strip().strip('"').rstrip("/")
        if line.startswith("EXPO_PUBLIC_REVENUECAT_TEST_API_KEY="):
            RC_KEY = line.split("=", 1)[1].strip().strip('"')

users = [open(f"/tmp/sub_user{s}.txt").read().strip() for s in ["", "2", "3", "4"]]


def login(u, p):
    r = requests.post(f"{BASE}/api/auth/login", data={"username": u, "password": p}, timeout=20)
    r.raise_for_status()
    return r.json()["access_token"]


for u in users:
    tok = login(u, "secret123")
    me = requests.get(f"{BASE}/api/auth/me", headers={"Authorization": f"Bearer {tok}"}, timeout=20).json()
    rc = requests.get(f"https://api.revenuecat.com/v1/subscribers/deckit_{me.get('uid')}",
                      headers={"Authorization": f"Bearer {RC_KEY}"}, timeout=20).json()
    ents = list(rc.get("subscriber", {}).get("entitlements", {}).keys())
    subs = rc.get("subscriber", {}).get("subscriptions", {})
    print(u, "| tier:", me.get("tier"), "| access_request:", me.get("access_request"), "| fee_exempt:", me.get("fee_exempt"),
          "| uid:", me.get("uid"), "| RC entitlements:", ents, "| RC subs:", {k: v.get("expires_date") for k, v in subs.items()})
    # also check RC by raw username (should be empty -> identity is uid-based)
    rc2 = requests.get(f"https://api.revenuecat.com/v1/subscribers/{u}", headers={"Authorization": f"Bearer {RC_KEY}"}, timeout=20).json()
    print("   RC by username entitlements:", list(rc2.get("subscriber", {}).get("entitlements", {}).keys()))

if "--cleanup" in sys.argv:
    atok = login("bbengtson", "Krummdeck")
    for u in users:
        r = requests.delete(f"{BASE}/api/admin/users/{u}", headers={"Authorization": f"Bearer {atok}"}, timeout=20)
        print("DELETE", u, r.status_code, r.text[:120])
        r2 = requests.post(f"{BASE}/api/auth/login", data={"username": u, "password": "secret123"}, timeout=20)
        print("   login after delete:", r2.status_code)
