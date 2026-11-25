# Probe: parallel burst via external URL — how many device keys / counts are created (diagnoses >5 401s)
import sys, uuid, re, concurrent.futures as cf
sys.path.insert(0, "/app/backend/tests")
from test_login_device_lock import BASE_URL, db, login

N = int(sys.argv[1]) if len(sys.argv) > 1 else 30
for trial in range(3):
    u = f"test_dl_probe_{uuid.uuid4().hex[:8]}"
    try:
        with cf.ThreadPoolExecutor(max_workers=N) as ex:
            codes = list(ex.map(lambda i: login(u, f"bad{i}").status_code, range(N)))
        print(f"trial {trial}: 401={codes.count(401)} 429={codes.count(429)} other={[c for c in codes if c not in (401,429)]}")
        for d in db.login_failures.find({"_id": {"$regex": f"^{re.escape(u)}"}}):
            print("   ", d["_id"].replace(u, "<u>"), "count", d["count"], "locked", bool(d.get("lock_until")))
        # sequential: how many distinct device keys for sequential requests
    finally:
        db.login_failures.delete_many({"_id": {"$regex": f"^{re.escape(u)}(\\|.*)?$"}})
