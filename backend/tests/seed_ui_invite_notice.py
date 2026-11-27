# Seed throwaway Leader/Members for the Home "Team invite" banner UI test (iteration 60).
# Usage: python seed_ui_invite_notice.py setup|cleanup
import json, os, sys, time, requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
STATE = "/tmp/invite_notice_state.json"
PW = "TestPass123!"


def reg(u, access):
    r = requests.post(f"{BASE}/api/auth/register", json={"name": f"TEST {u}", "email": f"{u}@example.com", "business": "TEST", "username": u, "password": PW, "access": access, "promo": "KrummBoys"})
    assert r.status_code == 200, (u, r.status_code, r.text)
    return r.json()["access_token"]


def h(t):
    return {"Authorization": f"Bearer {t}"}


def setup():
    sfx = str(int(time.time()))[-6:]
    names = {k: f"test_{k}{sfx}" for k in ("lead", "mem", "none", "lead2", "mema", "memb")}
    tok = {k: reg(u, "leader" if k.startswith("lead") else "member") for k, u in names.items()}
    # invite mem -> pending invite banner
    r = requests.post(f"{BASE}/api/team/invite", json={"username": names["mem"]}, headers=h(tok["lead"])); assert r.status_code == 200, r.text
    # lead2 team with mema+memb, then transfer to mema -> memb gets team_notice
    for k in ("mema", "memb"):
        r = requests.post(f"{BASE}/api/team/invite", json={"username": names[k]}, headers=h(tok["lead2"])); assert r.status_code == 200, r.text
        r = requests.post(f"{BASE}/api/team/accept", headers=h(tok[k])); assert r.status_code == 200, r.text
    r = requests.post(f"{BASE}/api/team/transfer", json={"username": names["mema"]}, headers=h(tok["lead2"])); assert r.status_code == 200, r.text
    me = {k: requests.get(f"{BASE}/api/auth/me", headers=h(tok[k])).json() for k in names}
    print(json.dumps({k: {"invite": v.get("invite"), "team_notice": v.get("team_notice"), "level": v.get("level"), "pending_payment": v.get("pending_payment")} for k, v in me.items()}, indent=1))
    json.dump({"names": names, "pw": PW}, open(STATE, "w"))
    print(json.dumps(names))


def cleanup():
    st = json.load(open(STATE))
    for u in st["names"].values():
        r = requests.post(f"{BASE}/api/auth/login", data={"username": u, "password": PW})
        if r.status_code != 200:
            print(u, "login", r.status_code); continue
        t = r.json()["access_token"]
        d = requests.post(f"{BASE}/api/auth/delete-account", json={"password": PW}, headers=h(t))
        print(u, d.status_code)


{"setup": setup, "cleanup": cleanup}[sys.argv[1]]()
