# Payments identity: stable per-account `uid` on login/register/me; new account reusing a soft-deleted username gets a NEW uid
import re
import uuid
import pytest
import requests

from test_fee_exempt import BASE_URL, ADMIN, _login, _h

HEX32 = re.compile(r"^[0-9a-f]{32}$")
CREATED = []


@pytest.fixture(scope="module")
def admin_tok():
    r = _login(ADMIN["username"], ADMIN["password"])
    assert r.status_code == 200
    return r.json()["access_token"]


@pytest.fixture(scope="module", autouse=True)
def cleanup(admin_tok):
    yield
    for u in CREATED:
        requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(admin_tok), timeout=20)


def _reg(username, access="leader", promo=""):
    body = {"name": "TEST_Uid", "email": f"{username}@example.com", "business": "TEST_Biz",
            "username": username, "password": "secret123", "access": access, "promo": promo}
    return requests.post(f"{BASE_URL}/api/auth/register", json=body, timeout=20)


class TestUid:
    def test_admin_existing_user_has_uid(self, admin_tok):
        r = _login(ADMIN["username"], ADMIN["password"])
        uid = r.json().get("uid", "")
        assert HEX32.match(uid), uid
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(admin_tok), timeout=20).json()
        assert me["uid"] == uid  # stable across login/me
        uid2 = _login(ADMIN["username"], ADMIN["password"]).json()["uid"]
        assert uid2 == uid  # stable across logins

    def test_register_returns_uid_matches_login_me(self):
        u = f"test_uid_{uuid.uuid4().hex[:6]}"
        r = _reg(u)
        assert r.status_code == 200, r.text
        CREATED.append(u)
        uid = r.json()["uid"]
        assert HEX32.match(uid)
        lg = _login(u, "secret123").json()
        assert lg["uid"] == uid
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(lg["access_token"]), timeout=20).json()
        assert me["uid"] == uid

    def test_uid_survives_approval(self, admin_tok):
        u = f"test_uid_ap_{uuid.uuid4().hex[:6]}"
        r = _reg(u)
        CREATED.append(u)
        uid = r.json()["uid"]
        assert r.json()["tier"] == "full" and r.json()["access_request"] == "approved"  # no approval step
        a = requests.post(f"{BASE_URL}/api/admin/users/{u}/revoke", headers=_h(admin_tok), timeout=20)
        assert a.status_code == 200
        a = requests.post(f"{BASE_URL}/api/admin/users/{u}/grant", headers=_h(admin_tok), timeout=20)
        assert a.status_code == 200
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_h(r.json()["access_token"]), timeout=20).json()
        assert me["uid"] == uid and me["tier"] == "full" and me["fee_exempt"] is False

    def test_uid_unique_between_accounts(self):
        a, b = f"test_uid_a_{uuid.uuid4().hex[:6]}", f"test_uid_b_{uuid.uuid4().hex[:6]}"
        ra, rb = _reg(a, "guest"), _reg(b, "guest")
        CREATED.extend([a, b])
        assert ra.json()["uid"] != rb.json()["uid"]

    def test_reused_username_after_soft_delete_gets_new_uid(self, admin_tok):
        u = f"test_uid_re_{uuid.uuid4().hex[:6]}"
        r1 = _reg(u)
        assert r1.status_code == 200
        old_uid = r1.json()["uid"]
        d = requests.delete(f"{BASE_URL}/api/admin/users/{u}", headers=_h(admin_tok), timeout=20)
        assert d.status_code == 200
        assert _login(u, "secret123").status_code == 401
        r2 = _reg(u)
        assert r2.status_code == 200, r2.text
        CREATED.append(u)
        new_uid = r2.json()["uid"]
        assert HEX32.match(new_uid) and new_uid != old_uid
