# Seed throwaway users for the monthly-fee UI test; prints JSON {role: username}. Password: secret123
import json
import sys
import uuid
import requests
from test_fee_exempt import BASE_URL, ADMIN, _login, _h

tok = _login(ADMIN["username"], ADMIN["password"]).json()["access_token"]
out = {}


def reg(key, access, promo=""):
    u = f"test_feeui_{key}_{uuid.uuid4().hex[:5]}"
    body = {"name": "TEST_FeeUI", "email": f"{u}@example.com", "business": "TEST_Biz", "username": u,
            "password": "secret123", "access": access, "promo": promo}
    r = requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)
    r.raise_for_status()
    out[key] = u
    return u


if len(sys.argv) > 1 and sys.argv[1] == "cleanup":
    for u in sys.argv[2:]:
        print(u, requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(tok), timeout=20).status_code)
    sys.exit(0)

for k in ("leader", "leader2"):
    u = reg(k, "leader")
    requests.post(f"{BASE_URL}/api/admin/requests/{u}/approve", headers=_h(tok), timeout=20).raise_for_status()
reg("promo", "leader", "KrummBoys")
reg("guest", "guest")
reg("pending", "leader")
print(json.dumps(out))
