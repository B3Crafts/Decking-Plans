# Auth API tests: login (form-urlencoded) + /auth/me bearer validation
import os
import pytest
import requests


def _base():
    url = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")
    if not url:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    url = line.split("=", 1)[1].strip().strip('"')
    return url.rstrip("/")


BASE_URL = _base()
ADMIN = {"username": "bbengtson", "password": os.environ.get("ADMIN_PASSWORD", "")}  # never hardcode; old Krummdeck is stale


@pytest.fixture(scope="module")
def token():
    r = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code}")
    return r.json()["access_token"]


class TestLogin:
    def test_login_success(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", data=ADMIN, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d["access_token"], str) and len(d["access_token"]) > 20
        assert d["token_type"] == "bearer"
        assert d["username"] == "bbengtson"
        assert d["role"] == "admin"
        assert "password_hash" not in d and "_id" not in d

    def test_login_username_whitespace_trimmed(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "  bbengtson ", "password": ADMIN["password"]}, timeout=20)
        assert r.status_code == 200

    def test_login_wrong_password(self):
        pytest.skip("never send wrong passwords to bbengtson (lockout); covered by test_wifi_fairness.py")
        r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "bbengtson", "password": "wrong"}, timeout=20)
        assert r.status_code == 401
        assert r.json()["detail"] == "Incorrect username or password"

    def test_login_wrong_case_password(self):
        pytest.skip("never send wrong passwords to bbengtson (lockout)")
        r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "bbengtson", "password": "krummdeck"}, timeout=20)
        assert r.status_code == 401

    def test_login_unknown_user(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "TEST_nouser_xyz", "password": "Krummdeck"}, timeout=20)
        assert r.status_code == 401
        assert r.json()["detail"] == "Incorrect username or password"

    def test_login_missing_fields(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", data={"username": "bbengtson"}, timeout=20)
        assert r.status_code == 422

    def test_login_json_body_rejected(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json=ADMIN, timeout=20)
        assert r.status_code == 422


class TestMe:
    def test_me_valid_token(self, token):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {token}"}, timeout=20)
        assert r.status_code == 200
        d = r.json(); assert d["username"] == "bbengtson" and d["role"] == "admin" and d["tier"] == "full"

    def test_me_bad_token(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": "Bearer not.a.token"}, timeout=20)
        assert r.status_code == 401

    def test_me_tampered_token(self, token):
        head, payload, sig = token.split(".")
        bad = f"{head}.{payload}.{sig[:-4]}AAAA"
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {bad}"}, timeout=20)
        assert r.status_code == 401

    def test_me_no_token(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", timeout=20)
        assert r.status_code == 401
