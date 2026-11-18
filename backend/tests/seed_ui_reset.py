# Helper: create a TEST_ user and pre-seed a known reset code (123456) so the UI forgot request is rate-limited (no email)
import sys
import uuid

sys.path.insert(0, "/app/backend/tests")
import requests
from test_password_reset import BASE_URL, _set_code

u = sys.argv[1] if len(sys.argv) > 1 else f"test_ui_{uuid.uuid4().hex[:6]}"
r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_UI", "email": "delivered@resend.dev", "business": "", "username": u, "password": "oldpass1", "access": "guest"}, timeout=20)
print(r.status_code, u)
_set_code(u, "123456")
