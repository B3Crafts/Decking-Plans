# One-off: soft-delete leftover turned-off TEST_* promo codes from earlier runs (allowed by main agent)
import requests


def _env(path, key):
    for line in open(path):
        if line.startswith(f"{key}="):
            return line.split("=", 1)[1].strip().strip('"')


B = _env("/app/frontend/.env", "EXPO_PUBLIC_BACKEND_URL").rstrip("/")
t = requests.post(f"{B}/api/auth/login", data={"username": "bbengtson", "password": "Krummdeck"}, timeout=20).json()["access_token"]
h = {"Authorization": f"Bearer {t}"}
L = requests.get(f"{B}/api/admin/promos", headers=h, timeout=30).json()
removed = []
for p in L:
    if p["code"].upper().startswith("TEST_") and not p["active"]:
        r = requests.delete(f"{B}/api/admin/promos/{p['code']}", headers=h, timeout=20)
        removed.append((p["code"], r.status_code))
print("removed:", removed)
print("remaining:", [(p["code"], p["active"]) for p in requests.get(f"{B}/api/admin/promos", headers=h, timeout=30).json()])
