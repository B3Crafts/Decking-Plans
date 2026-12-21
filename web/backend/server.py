import asyncio
import re
from contextlib import suppress
from fastapi import FastAPI, APIRouter, Query, Depends, Form, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse
import html
import ipaddress
import json
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
import jwt
from jwt.exceptions import InvalidTokenError
from pwdlib import PasswordHash
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel, ReturnDocument
from pymongo.errors import DuplicateKeyError
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List
import uuid
from datetime import datetime, timezone, timedelta


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import secrets  # noqa: E402
from email_service import reset_code_email, send_email  # noqa: E402  (needs env loaded first)
import web_payments as payments  # noqa: E402

# MongoDB connection
# The website keeps its OWN data (accounts, builds, teams, prices, payments), separate from the phone app.
# - Hosted with its own database: set WEB_MONGO_URL (+ optional WEB_DB_NAME); collections keep their plain names.
# - Otherwise (preview + Emergent deploy, where the app may use only the DB_NAME database): it shares that
#   database but every website collection is prefixed "web_" (web_users, web_builds, ...), so no data is shared.
mongo_url = os.environ.get('WEB_MONGO_URL') or os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
OWN_DB = bool(os.environ.get('WEB_MONGO_URL') or os.environ.get('WEB_DB_NAME'))
COLLECTION_PREFIX = "" if OWN_DB else os.environ.get('WEB_COLLECTION_PREFIX', 'web_')


class PrefixedDB:
    """Database handle whose collections (db.users / db["users"]) map to "<prefix>users"."""

    def __init__(self, real, prefix: str):
        self._real, self._prefix = real, prefix

    def __getitem__(self, name: str):
        return self._real[self._prefix + name]

    def __getattr__(self, name: str):
        if name.startswith("_"):
            raise AttributeError(name)
        return self._real[self._prefix + name]


_real_db = client[os.environ.get('WEB_DB_NAME') or os.environ['DB_NAME']]
db = PrefixedDB(_real_db, COLLECTION_PREFIX) if COLLECTION_PREFIX else _real_db

# One entry per collection: every field a route filters, sorts or dedupes on. Add the index in the same edit as the query.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("timestamp", DESCENDING)], name="timestamp_desc"),
    ],
    "users": [
        IndexModel([("username", ASCENDING)], name="username", unique=True),
        IndexModel([("team", ASCENDING)], name="team"),
        IndexModel([("team_invite", ASCENDING)], name="team_invite"),
        IndexModel([("uid", ASCENDING)], name="uid"),
        IndexModel([("web_sub.subscription_id", ASCENDING)], name="web_sub_id", sparse=True),
    ],
    "payment_transactions": [
        IndexModel([("session_id", ASCENDING)], name="session_id", unique=True),
        IndexModel([("stripe_subscription_id", ASCENDING)], name="sub_id"),
        IndexModel([("stripe_payment_intent_id", ASCENDING)], name="pi_id"),
    ],
    "login_failures": [IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0)],
    "forgot_counts": [IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0)],
    "builds": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("owner", ASCENDING), ("saved_at", DESCENDING)], name="owner_saved"),
    ],
    "promo_codes": [
        IndexModel([("code_lc", ASCENDING)], name="code_lc", unique=True),
    ],
    "password_resets": [
        IndexModel([("username", ASCENDING)], name="username", unique=True),
    ],
}

# ---------- Auth (JWT bearer, username + password) ----------
# Separate signing key, so phone-app tokens never work on the website (and vice versa).
JWT_SECRET_KEY = os.environ.get("WEB_JWT_SECRET_KEY") or (os.environ["JWT_SECRET_KEY"] + ":deckit-web")
JWT_ALGORITHM = os.environ["JWT_ALGORITHM"]
JWT_EXPIRE_MINUTES = int(os.environ["JWT_EXPIRE_MINUTES"])
ADMIN_USERNAME = os.environ["ADMIN_USERNAME"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]

password_hash = PasswordHash.recommended()
DUMMY_HASH = password_hash.hash("unusable-dummy-password")  # equalizes timing for unknown usernames
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    role: str
    tier: str
    access_request: str
    notice: str = ""
    fee_exempt: bool = False
    pending_payment: bool = False
    level: str = ""
    team: str = ""
    invite: str = ""
    uid: str = ""


class InviteReply(BaseModel):
    username: str
    decision: str  # "accept" | "decline"


class PublicUser(BaseModel):
    username: str
    role: str
    tier: str  # "full" or "guest"
    access_request: str  # "none" | "pending" | "approved" | "denied" | "revoked"
    notice: str = ""  # "granted" until the user dismisses the "you now have full access" banner
    team_notice: str = ""  # new team Leader's username until the Member dismisses the "new Leader" notice
    fee_exempt: bool = False  # admin and promo-code accounts skip the monthly fee
    pending_payment: bool = False  # signed up / upgraded but hasn't made the first payment yet
    level: str = ""  # "leader" | "member" ("" for guest accounts)
    team: str = ""  # member: username of the Leader whose team they're on
    invite: str = ""  # member: Leader who invited them (pending)
    invite_replies: list[InviteReply] = []  # leader: Members who answered their invites, until dismissed
    uid: str = ""  # stable account id (payments identity; never reused like usernames)
    web_subscribed: bool = False  # active Stripe subscription bought on the website


def to_public(u: dict) -> PublicUser:
    admin = u.get("role") == "admin"
    return PublicUser(
        username=u["username"],
        role=u.get("role", "user"),
        tier="full" if admin else u.get("tier", "guest"),
        access_request=u.get("access_request", "none"),
        notice=u.get("notice", ""),
        team_notice=u.get("team_notice", ""),
        fee_exempt=admin or bool(u.get("promo")),
        pending_payment=bool(u.get("pending_payment")) and not admin and not u.get("promo"),
        level=level_of(u),
        team=u.get("team", ""),
        invite=u.get("team_invite", ""),
        invite_replies=u.get("invite_replies", []) if level_of(u) == "leader" else [],
        uid=u.get("uid", ""),
        web_subscribed=payments.web_active(u),
    )


def level_of(u: dict) -> str:
    # Admin and pre-existing full accounts act as Leaders.
    if u.get("role") == "admin":
        return "leader"
    return u.get("level") or ("leader" if u.get("tier") == "full" else "")


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=120)
    business: str = Field(default="", max_length=120)
    username: str = Field(min_length=3, max_length=40)
    password: str = Field(min_length=6, max_length=128)
    access: str = Field(pattern="^(guest|full|leader|member)$")  # "full" = legacy alias for leader
    promo: str = Field(default="", max_length=40)  # valid code = full access without admin approval


def promo_users_q(code: str) -> dict:
    return {"$or": [{"promo_lc": code.lower()}, {"promo": {"$regex": f"^{re.escape(code)}$", "$options": "i"}}]}


async def promo_ok(code: str) -> bool:
    # Codes live in db.promo_codes (managed by the admin); PROMO_CODES in .env only seeds them.
    # Empty code -> False; bad / off / used-up code -> 400.
    c = code.strip()
    if not c:
        return False
    d = await db.promo_codes.find_one({"code_lc": c.lower(), "active": True, "deleted": {"$ne": True}}, {"_id": 0})
    if not d:
        raise HTTPException(status_code=400, detail="That promo code isn't valid")
    if d.get("max_uses") and await db.users.count_documents(promo_users_q(d["code"])) >= d["max_uses"]:
        raise HTTPException(status_code=400, detail="That promo code has been used up")
    return True


async def seed_promos() -> None:
    for raw in os.environ.get("PROMO_CODES", "").split(","):
        code = raw.strip()
        if code:
            await db.promo_codes.update_one(
                {"code_lc": code.lower()},
                {"$setOnInsert": {"code": code, "code_lc": code.lower(), "active": True, "created_at": datetime.now(timezone.utc).isoformat()}},
                upsert=True,
            )


class AccessRequest(BaseModel):
    username: str
    name: str
    email: str
    business: str
    created_at: str
    level: str = "leader"


def create_access_token(username: str, role: str, created_at: str) -> str:
    # "cid" pins the token to this exact account record, so a re-registered username can't reuse an old token.
    now = datetime.now(timezone.utc)
    payload = {"sub": username, "cid": created_at, "role": role, "iat": now, "exp": now + timedelta(minutes=JWT_EXPIRE_MINUTES)}
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)


def token_key(u: dict) -> str:
    # Rotated on password reset so older sessions stop working.
    return u.get("token_key") or u.get("created_at", "")


async def seed_admin() -> None:
    # Idempotent: inserts the admin once; if ADMIN_PASSWORD changes, the stored hash follows it
    # (and older admin sessions are signed out).
    existing = await db.users.find_one({"username": ADMIN_USERNAME})
    if existing is not None:
        if not password_hash.verify(ADMIN_PASSWORD, existing["password_hash"]):
            await db.users.update_one({"_id": existing["_id"]}, {"$set": {"password_hash": password_hash.hash(ADMIN_PASSWORD), "token_key": uuid.uuid4().hex}})
        return
    await db.users.insert_one({
        "username": ADMIN_USERNAME,
        "password_hash": password_hash.hash(ADMIN_PASSWORD),
        "role": "admin",
        "tier": "full",
        "access_request": "none",
        "disabled": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "uid": uuid.uuid4().hex,
    })


async def current_user(token: str = Depends(oauth2_scheme)) -> PublicUser:
    err = HTTPException(status_code=401, detail="Could not validate credentials", headers={"WWW-Authenticate": "Bearer"})
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
        username = payload.get("sub")
        cid = payload.get("cid")
        if not username or not cid:
            raise err
    except InvalidTokenError:
        raise err
    user = await db.users.find_one({"username": username}, {"_id": 0, "password_hash": 0})
    if not user or user.get("disabled", False) or token_key(user) != cid:
        raise err
    return to_public(user)


async def admin_user(user: PublicUser = Depends(current_user)) -> PublicUser:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    return user


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logging.getLogger(__name__).error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)

# Create the main app without a prefix
app = FastAPI()

# Probe endpoint for the deployer and pod health checks: root-level (not /api), no DB call.
@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class StatusCheckCreate(BaseModel):
    client_name: str

# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Hello World"}

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.dict()
    status_obj = StatusCheck(**status_dict)
    _ = await db.status_checks.insert_one(status_obj.dict())
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks(limit: int = Query(20, ge=1, le=100)):
    status_checks = await db.status_checks.find({}, {"_id": 0}).sort("timestamp", -1).limit(limit).to_list(limit)
    return [StatusCheck(**status_check) for status_check in status_checks]

LOGIN_MAX_FAILURES = 5  # per device (username + network address + app install id)
LOGIN_MAX_NETWORK_FAILURES = 20  # per username + network address, from any device
DEVICE_ID_RE = re.compile(r"[A-Za-z0-9-]{8,64}")
LOGIN_MAX_ACCOUNT_FAILURES = 50  # per username from all devices, stops guessing spread over many networks
LOGIN_LOCK = timedelta(minutes=15)
LOCKED_MSG = "Too many failed attempts. Try again in 15 minutes or reset your password."

# Cloudflare edge ranges: the X-Forwarded-For entry just before Cloudflare's own address is the
# address Cloudflare saw, which the client can't fake (anything further left is client-supplied).
CLOUDFLARE_NETS = [ipaddress.ip_network(n) for n in (
    "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
    "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
    "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
    "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32",
    "2a06:98c0::/29", "2c0f:f248::/32",
)]


def _is_cloudflare(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(addr in net for net in CLOUDFLARE_NETS)


def client_ip(request: Request) -> str:
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    for i in range(len(hops) - 1, 0, -1):
        if _is_cloudflare(hops[i]) and not _is_cloudflare(hops[i - 1]):
            return hops[i - 1]
    return hops[-1] if hops else (request.client.host if request.client else "unknown")


async def claim_login_attempt(key: str, limit: int, now: datetime) -> dict | None:
    """Count one attempt atomically (before the slow hash check, so parallel guesses can't slip
    past the limit). Returns the counter, or None when this key is locked / over the limit."""
    await db.login_failures.delete_one({"_id": key, "expires_at": {"$lte": now}})  # TTL cleanup is lazy
    rec = await db.login_failures.find_one_and_update(
        {"_id": key},
        {"$inc": {"count": 1}, "$setOnInsert": {"expires_at": now + LOGIN_LOCK}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    locked = rec.get("lock_until") and rec["lock_until"].replace(tzinfo=timezone.utc) > now
    return None if locked or rec["count"] > limit else rec


@api_router.post("/auth/login", response_model=Token)
async def login(request: Request, form: OAuth2PasswordRequestForm = Depends()):
    user = await verify_login(request, form.username, form.password)
    pub = to_public(user)
    return Token(access_token=create_access_token(pub.username, pub.role, token_key(user)), **pub.model_dump())


async def verify_login(request: Request, username: str, password: str) -> dict:
    # Brute-force guard, three layers, each locking for 15 minutes:
    #   - 5 wrong passwords from one app install (X-Device-Id) on one network -> only that device is locked,
    #     so co-workers on the same Wi-Fi keep logging in normally;
    #   - 20 wrong from one network (catches device-id rotation) -> that username is locked on that network;
    #   - 50 wrong from anywhere -> the username itself is locked.
    # Tracked for any typed username, so locks don't reveal which accounts exist.
    # Shared by app login and the web account-deletion page.
    name = username.strip().lower()[:100]
    ip = client_ip(request)
    device_id = request.headers.get("x-device-id", "")
    if not DEVICE_ID_RE.fullmatch(device_id):
        device_id = "-"
    now = datetime.now(timezone.utc)
    tiers = [(f"{name}|{ip}|{device_id}", LOGIN_MAX_FAILURES), (f"{name}|{ip}", LOGIN_MAX_NETWORK_FAILURES), (name, LOGIN_MAX_ACCOUNT_FAILURES)]
    recs = []
    for key, limit in tiers:
        rec = await claim_login_attempt(key, limit, now)
        if rec is None:
            # A wider lock refused this try: give back the counts already taken, so the owner's own
            # device isn't left locked after the wider lock ends.
            for (prev, _), _r in zip(tiers, recs):
                await db.login_failures.update_one({"_id": prev}, {"$inc": {"count": -1}})
            raise HTTPException(status_code=429, detail=LOCKED_MSG)
        recs.append(rec)
    user = await db.users.find_one({"username": name})  # usernames are stored lower-case
    stored = user["password_hash"] if user else DUMMY_HASH
    valid = password_hash.verify(password, stored)
    if not user or not valid or user.get("disabled", False):
        hit = False
        for (key, limit), rec in zip(tiers, recs):
            if rec["count"] >= limit:
                hit = True
                await db.login_failures.update_one({"_id": key}, {"$set": {"lock_until": now + LOGIN_LOCK, "expires_at": now + LOGIN_LOCK}})
        if hit:
            raise HTTPException(status_code=429, detail=LOCKED_MSG)
        raise HTTPException(status_code=401, detail="Incorrect username or password", headers={"WWW-Authenticate": "Bearer"})
    # Success clears this device's counter; the wider ones only drop by this attempt.
    await db.login_failures.delete_one({"_id": tiers[0][0]})
    for key, _ in tiers[1:]:
        await db.login_failures.update_one({"_id": key}, {"$inc": {"count": -1}})
    return user


@api_router.post("/auth/register", response_model=Token)
async def register(body: RegisterIn):
    username = body.username.strip().lower()
    email = body.email.strip().lower()
    if not re.fullmatch(r"[a-z0-9._-]{3,40}", username):
        raise HTTPException(status_code=422, detail="Username can use letters, numbers, dot, dash and underscore only")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    if await db.users.find_one({"username": username}):
        raise HTTPException(status_code=409, detail="Username already taken")
    if body.access == "guest" and body.promo.strip():
        raise HTTPException(status_code=400, detail="Promo codes are only for Leader or Member accounts")
    promo = await promo_ok(body.promo)
    doc = {
        "username": username,
        "password_hash": password_hash.hash(body.password),
        "role": "user",
        # Leaders/Members are approved right away; the app unlocks full features once they pay (or with a promo code).
        "tier": "guest" if body.access == "guest" else "full",
        "access_request": "none" if body.access == "guest" else "approved",
        "pending_payment": body.access != "guest" and not promo,  # new paying account: locked to the pay screen until first payment
        "level": "" if body.access == "guest" else ("member" if body.access == "member" else "leader"),
        **({"promo": body.promo.strip(), "promo_lc": body.promo.strip().lower(), "notice": ""} if promo else {}),
        "name": body.name.strip(),
        "email": email,
        "business": body.business.strip(),
        "disabled": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "uid": uuid.uuid4().hex,
    }
    try:
        await db.users.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Username already taken")
    pub = to_public(doc)
    return Token(access_token=create_access_token(pub.username, pub.role, token_key(doc)), **pub.model_dump())


@api_router.get("/admin/requests", response_model=List[AccessRequest])
async def list_requests(_: PublicUser = Depends(admin_user)):
    docs = await db.users.find({"access_request": "pending"}, {"_id": 0, "username": 1, "name": 1, "email": 1, "business": 1, "created_at": 1, "level": 1, "upgrade_requested_at": 1}).to_list(500)
    # Guests who asked later from inside the planner show their request date, not their sign-up date.
    out = [AccessRequest(**{"business": "", **d, "created_at": d.pop("upgrade_requested_at", None) or d["created_at"], "level": d.get("level") or "leader"}) for d in docs]
    return sorted(out, key=lambda r: r.created_at)


@api_router.post("/admin/requests/{username}/{decision}")
async def decide_request(username: str, decision: str, _: PublicUser = Depends(admin_user)):
    if decision not in ("approve", "deny"):
        raise HTTPException(status_code=404, detail="Unknown action")
    username = username.strip().lower()
    update = {"tier": "full", "access_request": "approved", "notice": "granted"} if decision == "approve" else {"access_request": "denied"}
    res = await db.users.update_one({"username": username, "access_request": "pending"}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="No pending request for this user")
    return {"username": username, **update}


class ManagedUser(BaseModel):
    username: str
    name: str
    email: str
    business: str
    tier: str
    access_request: str
    created_at: str
    level: str = ""
    team: str = ""


@api_router.get("/admin/users", response_model=List[ManagedUser])
async def list_users(_: PublicUser = Depends(admin_user)):
    docs = await db.users.find(
        {"role": {"$ne": "admin"}, "deleted": {"$ne": True}},
        {"_id": 0, "username": 1, "name": 1, "email": 1, "business": 1, "tier": 1, "access_request": 1, "created_at": 1, "level": 1, "team": 1},
    ).sort("created_at", -1).to_list(1000)
    return [ManagedUser(**{"name": "", "email": "", "business": "", "tier": "guest", "access_request": "none", "created_at": "", "team": "", **d, "level": level_of(d)}) for d in docs]


@api_router.post("/admin/users/{username}/{action}")
async def manage_user(username: str, action: str, _: PublicUser = Depends(admin_user)):
    if action not in ("grant", "revoke"):
        raise HTTPException(status_code=404, detail="Unknown action")
    username = username.strip().lower()
    update = {"tier": "full", "access_request": "approved", "notice": "granted"} if action == "grant" else {"tier": "guest", "access_request": "revoked", "notice": ""}
    res = await db.users.update_one({"username": username, "role": {"$ne": "admin"}, "deleted": {"$ne": True}}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    return {"username": username, **update}


async def soft_delete_user(username: str, scrub: bool = False) -> bool:
    # Soft delete: keep the record, block sign-in, and free the username for reuse.
    # scrub=True (user deleted their own account) also wipes their personal details and password.
    now = datetime.now(timezone.utc).isoformat()
    renamed = f"{username}#deleted-{uuid.uuid4().hex[:8]}"
    update = {"username": renamed, "deleted_username": username, "deleted": True, "disabled": True, "access_request": "none", "deleted_at": now}
    if scrub:
        update.update({"name": "", "email": "", "business": "", "password_hash": "", "deleted_username": "", "deleted_by": "self"})
    res = await db.users.update_one({"username": username, "role": {"$ne": "admin"}, "deleted": {"$ne": True}}, {"$set": update})
    if res.matched_count == 0:
        return False
    await db.password_resets.delete_one({"username": username})
    # Keep their builds with the renamed record so a new account with this username can't inherit them.
    await db.builds.update_many({"owner": username}, {"$set": {"owner": renamed}})
    # Drop team links in both directions.
    await db.users.update_many({"team": username}, {"$set": {"team": ""}})
    await db.users.update_many({"team_invite": username}, {"$set": {"team_invite": ""}})
    # Their team price list is keyed by username: empty it so a new account with this name starts clean.
    await db.team_prices.update_one({"_id": username}, {"$set": {"items": [], "cleared_for": renamed}})
    if scrub:  # customer names in their builds are personal data too
        await db.builds.update_many({"owner": renamed}, {"$set": {"customer": "", "deleted": True}})
    return True


@api_router.delete("/admin/users/{username}")
async def delete_user(username: str, _: PublicUser = Depends(admin_user)):
    username = username.strip().lower()
    if not await soft_delete_user(username):
        raise HTTPException(status_code=404, detail="User not found")
    return {"username": username, "deleted": True}


class DeleteMeIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)


@api_router.post("/auth/delete-account")
async def delete_my_account(body: DeleteMeIn, user: PublicUser = Depends(current_user)):
    # Users delete their own account (App Store 5.1.1(v)); password confirms it's really them.
    if user.role == "admin":
        raise HTTPException(status_code=403, detail="The admin account can't be deleted from the app")
    doc = await db.users.find_one({"username": user.username, **ACTIVE}, {"password_hash": 1})
    stored = (doc or {}).get("password_hash") or ""
    if not stored or not password_hash.verify(body.password, stored):
        raise HTTPException(status_code=403, detail="Wrong password")
    if not await soft_delete_user(user.username, scrub=True):
        raise HTTPException(status_code=404, detail="Account not found")
    return {"deleted": True}


@api_router.post("/auth/paid")
async def first_payment_done(user: PublicUser = Depends(current_user)):
    # App reports the first subscription purchase; after this the account can't use "cancel sign-up".
    await db.users.update_one({"username": user.username, **ACTIVE}, {"$set": {"pending_payment": False}})
    return {"ok": True}


@api_router.post("/auth/cancel-signup")
async def cancel_signup(user: PublicUser = Depends(current_user)):
    # Leader/Member who backs out of the first payment: a guest who upgraded goes back to guest,
    # a brand-new account is deleted. Promo-code and admin accounts never pay, so never need this.
    # Only accounts still waiting on their first payment can cancel; paid / older accounts use Delete account.
    if user.role == "admin" or user.fee_exempt or user.tier != "full" or not user.pending_payment:
        raise HTTPException(status_code=403, detail="Nothing to cancel")
    doc = await db.users.find_one({"username": user.username, **ACTIVE}, {"upgrade_requested_at": 1})
    if doc and doc.get("upgrade_requested_at"):
        await db.users.update_one(
            {"username": user.username},
            {"$set": {"tier": "guest", "access_request": "none", "level": "", "notice": "", "pending_payment": False}, "$unset": {"upgrade_requested_at": ""}},
        )
        return {"reverted": True}
    if not await soft_delete_user(user.username, scrub=True):
        raise HTTPException(status_code=404, detail="Account not found")
    return {"deleted": True}


@api_router.post("/auth/team-notice/ack", response_model=PublicUser)
async def ack_team_notice(user: PublicUser = Depends(current_user)):
    await db.users.update_one({"username": user.username}, {"$set": {"team_notice": ""}})
    return user.model_copy(update={"team_notice": ""})


@api_router.post("/auth/invite-replies/ack", response_model=PublicUser)
async def ack_invite_replies(user: PublicUser = Depends(current_user)):
    await db.users.update_one({"username": user.username}, {"$set": {"invite_replies": []}})
    return user.model_copy(update={"invite_replies": []})


@api_router.post("/auth/notice/ack", response_model=PublicUser)
async def ack_notice(user: PublicUser = Depends(current_user)):
    await db.users.update_one({"username": user.username}, {"$set": {"notice": ""}})
    return user.model_copy(update={"notice": ""})


class ForgotIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)


class ResetIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    code: str = Field(min_length=6, max_length=6)
    password: str = Field(min_length=6, max_length=128)


RESET_TTL = timedelta(minutes=15)
RESET_RESEND_AFTER = timedelta(seconds=60)
RESET_MAX_ATTEMPTS = 5
FORGOT_MAX_PER_HOUR = 5


@api_router.post("/auth/forgot")
async def forgot_password(body: ForgotIn):
    # Same reply whether or not the account exists, so usernames can't be probed.
    reply = {"ok": True, "message": "If that account has an email on file, a reset code is on its way."}
    username = body.username.strip().lower()
    now = datetime.now(timezone.utc)
    # At most FORGOT_MAX_PER_HOUR requests per username per hour (on top of one code per minute).
    await db.forgot_counts.delete_one({"_id": username[:100], "expires_at": {"$lte": now}})
    rec = await db.forgot_counts.find_one_and_update(
        {"_id": username[:100]},
        {"$inc": {"count": 1}, "$setOnInsert": {"expires_at": now + timedelta(hours=1)}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    if rec["count"] > FORGOT_MAX_PER_HOUR:
        return reply
    user = await db.users.find_one({"username": username, "deleted": {"$ne": True}, "disabled": {"$ne": True}}, {"_id": 0, "email": 1, "name": 1})
    if not user or not user.get("email"):
        return reply
    prev = await db.password_resets.find_one({"username": username}, {"_id": 0, "sent_at": 1})
    if prev and datetime.fromisoformat(prev["sent_at"]) > now - RESET_RESEND_AFTER:
        return reply  # rate limit: one code per minute
    code = f"{secrets.randbelow(1_000_000):06d}"
    await db.password_resets.update_one(
        {"username": username},
        {"$set": {"code_hash": password_hash.hash(code), "sent_at": now.isoformat(), "expires_at": (now + RESET_TTL).isoformat(), "attempts": 0}},
        upsert=True,
    )
    subject, html = reset_code_email(user.get("name", ""), code)
    try:
        await send_email(to=user["email"], subject=subject, html=html)
    except HTTPException:
        # Don't reveal the account exists or block a retry when the email didn't go out.
        await db.password_resets.delete_one({"username": username})
    return reply


@api_router.post("/auth/reset", response_model=Token)
async def reset_password(body: ResetIn):
    bad = HTTPException(status_code=400, detail="Invalid or expired code")
    username = body.username.strip().lower()
    # Claim an attempt atomically before the (slow) hash check so parallel guesses can't exceed the limit.
    rec = await db.password_resets.find_one_and_update(
        {"username": username, "attempts": {"$lt": RESET_MAX_ATTEMPTS}, "expires_at": {"$gt": datetime.now(timezone.utc).isoformat()}},
        {"$inc": {"attempts": 1}},
        projection={"_id": 0},
    )
    if not rec or not password_hash.verify(body.code.strip(), rec["code_hash"]):
        raise bad
    user = await db.users.find_one({"username": username, "deleted": {"$ne": True}, "disabled": {"$ne": True}})
    if not user:
        raise bad
    user["token_key"] = uuid.uuid4().hex
    await db.users.update_one({"username": username}, {"$set": {"password_hash": password_hash.hash(body.password), "token_key": user["token_key"]}})
    await db.password_resets.delete_one({"username": username})
    pub = to_public(user)
    return Token(access_token=create_access_token(pub.username, pub.role, token_key(user)), **pub.model_dump())


class UpgradeIn(BaseModel):
    level: str = Field(pattern="^(leader|member)$")
    promo: str = Field(default="", max_length=40)


@api_router.post("/auth/upgrade", response_model=PublicUser)
async def request_upgrade(body: UpgradeIn, user: PublicUser = Depends(current_user)):
    # Guest accounts ask for full access in-app; a valid promo code upgrades them right away.
    # Accounts whose access the admin removed can't upgrade themselves.
    if user.role == "admin" or user.tier == "full":
        raise HTTPException(status_code=409, detail="You already have full access")
    if user.access_request == "pending":
        raise HTTPException(status_code=409, detail="Your request is already waiting for approval")
    if user.access_request == "revoked":
        raise HTTPException(status_code=403, detail="Full access was removed by the admin")
    code = body.promo.strip()
    promo = await promo_ok(code)
    update = {"level": body.level, "upgrade_requested_at": datetime.now(timezone.utc).isoformat()}
    update.update({"tier": "full", "access_request": "approved", "notice": "granted" if promo else "", "pending_payment": not promo})
    if promo:
        update.update({"promo": code, "promo_lc": code.lower()})
    res = await db.users.update_one({"username": user.username, "tier": {"$ne": "full"}, "access_request": {"$in": ["none", "denied"]}, **ACTIVE}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=409, detail="Could not update your account")
    return to_public(await db.users.find_one({"username": user.username}, {"_id": 0, "password_hash": 0}))


@api_router.get("/auth/me", response_model=PublicUser)
async def me(user: PublicUser = Depends(current_user)):
    return user

# Include the router in the main app
# ---------- Promo codes (admin) ----------
class PromoIn(BaseModel):
    code: str = Field(pattern=r"^[A-Za-z0-9_-]{3,40}$")
    max_uses: int | None = Field(default=None, ge=1, le=100000)  # None = unlimited


class PromoLimitIn(BaseModel):
    max_uses: int | None = Field(default=None, ge=1, le=100000)


class PromoOut(BaseModel):
    code: str
    active: bool
    uses: int
    created_at: str
    max_uses: int | None = None
    recent: List[str] = []  # latest usernames that signed up with it


async def promo_out(d: dict) -> PromoOut:
    q = promo_users_q(d["code"])
    uses = await db.users.count_documents(q)
    recent = await db.users.find(q, {"_id": 0, "username": 1, "deleted_username": 1}).sort("created_at", -1).to_list(5)
    return PromoOut(code=d["code"], active=d.get("active", True), uses=uses, created_at=d.get("created_at", ""), max_uses=d.get("max_uses"), recent=[u.get("deleted_username") or u["username"] for u in recent])


@api_router.put("/admin/promos/{code}", response_model=PromoOut)
async def set_promo_limit(code: str, body: PromoLimitIn, _: PublicUser = Depends(admin_user)):
    d = await db.promo_codes.find_one_and_update({"code_lc": code.strip().lower(), "deleted": {"$ne": True}}, {"$set": {"max_uses": body.max_uses}}, projection={"_id": 0}, return_document=True)
    if not d:
        raise HTTPException(status_code=404, detail="Promo code not found")
    return await promo_out(d)


@api_router.get("/admin/promos", response_model=List[PromoOut])
async def list_promos(_: PublicUser = Depends(admin_user)):
    docs = await db.promo_codes.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [await promo_out(d) for d in docs]


@api_router.post("/admin/promos", response_model=PromoOut)
async def create_promo(body: PromoIn, _: PublicUser = Depends(admin_user)):
    code = body.code.strip()
    doc = {"code": code, "code_lc": code.lower(), "active": True, "max_uses": body.max_uses, "created_at": datetime.now(timezone.utc).isoformat()}
    try:
        await db.promo_codes.insert_one(dict(doc))
    except DuplicateKeyError:
        # A removed code with the same name can be brought back.
        res = await db.promo_codes.update_one({"code_lc": doc["code_lc"], "deleted": True}, {"$set": doc, "$unset": {"deleted": "", "deleted_at": ""}})
        if res.matched_count == 0:
            raise HTTPException(status_code=409, detail="That promo code already exists")
    return await promo_out(doc)


@api_router.delete("/admin/promos/{code}")
async def delete_promo(code: str, _: PublicUser = Depends(admin_user)):
    # Soft delete: hidden and unusable; the record stays so the .env seed doesn't bring it back.
    res = await db.promo_codes.update_one(
        {"code_lc": code.strip().lower(), "deleted": {"$ne": True}},
        {"$set": {"deleted": True, "active": False, "deleted_at": datetime.now(timezone.utc).isoformat()}},
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Promo code not found")
    return {"code": code, "deleted": True}


@api_router.post("/admin/promos/{code}/{state}", response_model=PromoOut)
async def set_promo(code: str, state: str, _: PublicUser = Depends(admin_user)):
    if state not in ("on", "off"):
        raise HTTPException(status_code=404, detail="Unknown action")
    d = await db.promo_codes.find_one_and_update({"code_lc": code.strip().lower(), "deleted": {"$ne": True}}, {"$set": {"active": state == "on"}}, projection={"_id": 0}, return_document=True)
    if not d:
        raise HTTPException(status_code=404, detail="Promo code not found")
    return await promo_out(d)


# ---------- Teams: Leaders invite Members by username ----------
ACTIVE = {"deleted": {"$ne": True}, "disabled": {"$ne": True}}


async def full_user(user: PublicUser = Depends(current_user)) -> PublicUser:
    if user.tier != "full":
        raise HTTPException(status_code=403, detail="Full access required")
    return user


async def leader_user(user: PublicUser = Depends(full_user)) -> PublicUser:
    if user.level != "leader":
        raise HTTPException(status_code=403, detail="Leaders only")
    return user


async def member_user(user: PublicUser = Depends(full_user)) -> PublicUser:
    if user.level != "member":
        raise HTTPException(status_code=403, detail="Members only")
    return user


class TeamPerson(BaseModel):
    username: str
    name: str = ""


class TeamView(BaseModel):
    level: str
    team_name: str = ""  # set by the Leader, shown to everyone on the team
    members: List[TeamPerson] = []  # leader view: their members; member view: their teammates
    invites: List[TeamPerson] = []  # leader view: invited, not yet accepted
    leader: TeamPerson | None = None  # member view
    invite: TeamPerson | None = None  # member view: pending invite from a leader


class InviteIn(BaseModel):
    username: str = Field(min_length=1, max_length=40)


# A team Leader with full access: a full-tier account, or the admin (whose record has no tier).
FULL_LEADER = {"$or": [{"tier": "full"}, {"role": "admin"}]}


async def person(username: str) -> TeamPerson | None:
    if not username:
        return None
    d = await db.users.find_one({"username": username, **ACTIVE}, {"_id": 0, "username": 1, "name": 1})
    return TeamPerson(**{"name": "", **d}) if d else None


@api_router.get("/team", response_model=TeamView)
async def get_team(user: PublicUser = Depends(full_user)):
    if user.level == "leader":
        proj = {"_id": 0, "username": 1, "name": 1}
        members = await db.users.find({"team": user.username, "tier": "full", **ACTIVE}, proj).sort("username", 1).to_list(500)
        invites = await db.users.find({"team_invite": user.username, **ACTIVE}, proj).sort("username", 1).to_list(500)
        mine = await db.users.find_one({"username": user.username}, {"_id": 0, "team_name": 1}) or {}
        return TeamView(level="leader", team_name=mine.get("team_name", ""), members=[TeamPerson(**{"name": "", **m}) for m in members], invites=[TeamPerson(**{"name": "", **m}) for m in invites])
    me = await db.users.find_one({"username": user.username}, {"_id": 0, "team": 1, "team_invite": 1})
    leader = me.get("team", "")
    # Members see everyone else on their team (names only, no management actions).
    mates = (
        await db.users.find({"team": leader, "tier": "full", "username": {"$ne": user.username}, **ACTIVE}, {"_id": 0, "username": 1, "name": 1}).sort("username", 1).to_list(500)
        if leader
        else []
    )
    lead_doc = (await db.users.find_one({"username": leader, **ACTIVE}, {"_id": 0, "team_name": 1}) or {}) if leader else {}
    return TeamView(level="member", team_name=lead_doc.get("team_name", ""), leader=await person(leader), invite=await person(me.get("team_invite", "")), members=[TeamPerson(**{"name": "", **m}) for m in mates])


class TeamNameIn(BaseModel):
    name: str = Field("", max_length=40)


@api_router.put("/team/name")
async def set_team_name(body: TeamNameIn, user: PublicUser = Depends(leader_user)):
    name = " ".join(body.name.split())[:40]  # tidy spaces; empty clears the name
    await db.users.update_one({"username": user.username}, {"$set": {"team_name": name}})
    return {"team_name": name}


@api_router.post("/team/invite", response_model=TeamPerson)
async def invite_member(body: InviteIn, user: PublicUser = Depends(leader_user)):
    username = body.username.strip().lower()
    target = await db.users.find_one({"username": username, "role": {"$ne": "admin"}, **ACTIVE}, {"_id": 0})
    if not target or target.get("level") != "member":
        raise HTTPException(status_code=404, detail="No Member account with that username")
    if target.get("tier") != "full":
        raise HTTPException(status_code=409, detail="That Member doesn't have full access yet")
    if target.get("team") == user.username:
        raise HTTPException(status_code=409, detail="Already on your team")
    if target.get("team"):
        raise HTTPException(status_code=409, detail="That Member is already on another team")
    if target.get("team_invite") == user.username:
        raise HTTPException(status_code=409, detail="Already invited")
    if target.get("team_invite"):
        raise HTTPException(status_code=409, detail="That Member already has a pending invite from another Leader")
    res = await db.users.update_one({"username": username, "team": {"$in": ["", None]}, "team_invite": {"$in": ["", None]}}, {"$set": {"team_invite": user.username}})
    if res.matched_count == 0:
        raise HTTPException(status_code=409, detail="That Member is already on another team")
    return TeamPerson(username=username, name=target.get("name", ""))


@api_router.delete("/team/invite/{username}")
async def cancel_invite(username: str, user: PublicUser = Depends(leader_user)):
    await db.users.update_one({"username": username.strip().lower(), "team_invite": user.username}, {"$set": {"team_invite": ""}})
    return {"ok": True}


@api_router.delete("/team/members/{username}")
async def remove_member(username: str, user: PublicUser = Depends(leader_user)):
    res = await db.users.update_one({"username": username.strip().lower(), "team": user.username}, {"$set": {"team": "", "team_notice": ""}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not on your team")
    return {"ok": True}


@api_router.post("/team/transfer", response_model=TeamPerson)
async def transfer_leadership(body: InviteIn, user: PublicUser = Depends(leader_user)):
    # Only one Leader per team: promoting a Member hands the team to them and makes the old Leader a Member of it.
    if user.role == "admin":
        raise HTTPException(status_code=403, detail="The admin account can't hand over its team")
    username = body.username.strip().lower()
    target = await db.users.find_one({"username": username, "team": user.username, "tier": "full", **ACTIVE}, {"_id": 0, "username": 1, "name": 1})
    if not target:
        raise HTTPException(status_code=404, detail="Not on your team")
    # Step down first, conditionally, so two transfers sent at once can't both succeed (two Leaders).
    res = await db.users.update_one({"username": user.username, "level": "leader"}, {"$set": {"level": "member", "team": username, "team_invite": ""}})
    if res.modified_count == 0:
        raise HTTPException(status_code=409, detail="You're no longer the team Leader")
    await db.users.update_one({"username": username}, {"$set": {"level": "leader", "team": "", "team_invite": ""}})
    # Other Members move over and get a one-time "your team has a new Leader" notice on Home.
    await db.users.update_many({"team": user.username, "username": {"$ne": user.username}}, {"$set": {"team": username, "team_notice": username}})
    await db.users.update_one({"username": username}, {"$set": {"team_notice": ""}})
    # The team name follows the Leader role too.
    old_name = (await db.users.find_one({"username": user.username}, {"_id": 0, "team_name": 1}) or {}).get("team_name", "")
    await db.users.update_one({"username": username}, {"$set": {"team_name": old_name}})
    await db.users.update_one({"username": user.username}, {"$set": {"team_name": ""}})
    # The team's price list follows the Leader role.
    old_prices = await db.team_prices.find_one({"_id": user.username})
    if old_prices and (old_prices.get("items") or old_prices.get("dealer_markup") or old_prices.get("customer_markup")):
        await db.team_prices.update_one({"_id": username}, {"$set": {"items": old_prices.get("items", []), "dealer_markup": old_prices.get("dealer_markup", 0), "customer_markup": old_prices.get("customer_markup", 0), "updated_at": datetime.now(timezone.utc).isoformat()}}, upsert=True)
        await db.team_prices.update_one({"_id": user.username}, {"$set": {"items": [], "dealer_markup": 0, "customer_markup": 0}})
    await db.users.update_many({"team_invite": user.username}, {"$set": {"team_invite": username}})
    return TeamPerson(username=username, name=target.get("name", ""))


@api_router.post("/team/{decision}")
async def answer_invite(decision: str, user: PublicUser = Depends(member_user)):
    if decision == "leave":
        await db.users.update_one({"username": user.username}, {"$set": {"team": "", "team_notice": ""}})
        return {"ok": True}
    if decision not in ("accept", "decline"):
        raise HTTPException(status_code=404, detail="Unknown action")
    me = await db.users.find_one({"username": user.username}, {"_id": 0, "team_invite": 1})
    leader = me.get("team_invite", "")
    if not leader:
        raise HTTPException(status_code=404, detail="No pending invite")
    update = {"team_invite": ""}
    if decision == "accept":
        if not await db.users.find_one({"username": leader, **FULL_LEADER, **ACTIVE}):
            await db.users.update_one({"username": user.username}, {"$set": update})
            raise HTTPException(status_code=404, detail="That Leader no longer has full access")
        update["team"] = leader
        update["team_notice"] = ""  # joined a different team: the old "new Leader" notice no longer applies
    await db.users.update_one({"username": user.username}, {"$set": update})
    # Let the inviting Leader know on their Home screen (kept to the latest 20 replies).
    reply = {"username": user.username, "decision": decision}
    await db.users.update_one({"username": leader}, {"$push": {"invite_replies": {"$each": [reply], "$slice": -20}}})
    return {"ok": True, "team": update.get("team", "")}


# ---------- Saved builds (cloud): shared with everyone on the owner's team ----------
class BuildIn(BaseModel):
    customer: str = Field(min_length=1, max_length=60)
    summary: str = Field(default="", max_length=300)
    params: dict[str, str]


class BuildOut(BuildIn):
    id: str
    owner: str
    saved_at: str
    shared: bool = False  # true when a teammate saved it
    edited_by: str = ""  # who last saved changes (the owner until someone edits it)


async def team_owners(user: PublicUser) -> List[str]:
    # Everyone on a team (the Leader plus Members with full access) shares builds.
    leader = user.username if user.level == "leader" else user.team
    if not leader:
        return [user.username]
    lead = await db.users.find_one({"username": leader, **FULL_LEADER, **ACTIVE}, {"_id": 0, "username": 1})
    if not lead:
        return [user.username]
    members = await db.users.find({"team": leader, "tier": "full", **ACTIVE}, {"_id": 0, "username": 1}).to_list(1000)
    return list({user.username, leader, *(m["username"] for m in members)})


# --- Team pricing: the Leader sets a price per material item; the whole team sees costs. ---
class PricesIn(BaseModel):
    prices: dict[str, float] = Field(default_factory=dict)
    dealer_markup: float = Field(0, ge=0, le=1000)  # percent added on top of material cost
    customer_markup: float = Field(0, ge=0, le=1000)


class PricesOut(BaseModel):
    prices: dict[str, float]
    can_edit: bool
    dealer_markup: float = 0
    customer_markup: float = 0


async def pricing_leader(user: PublicUser) -> str | None:
    # The team whose price list this user sees: their own as Leader, or their Leader's.
    leader = user.username if user.level == "leader" else user.team
    if not leader:
        return None
    if leader != user.username and not await db.users.find_one({"username": leader, **FULL_LEADER, **ACTIVE}, {"_id": 1}):
        return None
    return leader


@api_router.get("/team/prices", response_model=PricesOut)
async def get_prices(user: PublicUser = Depends(full_user)):
    leader = await pricing_leader(user)
    doc = await db.team_prices.find_one({"_id": leader}) if leader else None
    # Stored as a list: item keys contain dots and quotes, which Mongo field names don't like.
    d = doc or {}
    return PricesOut(prices={x["k"]: x["v"] for x in d.get("items", [])}, can_edit=user.level == "leader", dealer_markup=d.get("dealer_markup", 0), customer_markup=d.get("customer_markup", 0))


@api_router.put("/team/prices", response_model=PricesOut)
async def put_prices(body: PricesIn, user: PublicUser = Depends(leader_user)):
    if len(body.prices) > 2000:
        raise HTTPException(status_code=400, detail="Too many items")
    clean: dict[str, float] = {}
    for k, v in body.prices.items():
        k = k.strip()[:200]
        if not k or not (0 < v <= 1_000_000):
            continue  # blank / zero clears that item's price
        clean[k] = round(float(v), 2)
    await db.team_prices.update_one({"_id": user.username}, {"$set": {"items": [{"k": k, "v": v} for k, v in clean.items()], "dealer_markup": round(body.dealer_markup, 2), "customer_markup": round(body.customer_markup, 2), "updated_at": datetime.now(timezone.utc).isoformat()}}, upsert=True)
    return PricesOut(prices=clean, can_edit=True, dealer_markup=round(body.dealer_markup, 2), customer_markup=round(body.customer_markup, 2))


async def team_owner_ok(user: PublicUser, owner: str) -> bool:
    return owner == user.username or owner in await team_owners(user)


def build_out(d: dict, me: str) -> BuildOut:
    return BuildOut(**{k: d[k] for k in ("id", "owner", "customer", "summary", "params", "saved_at")}, shared=d["owner"] != me, edited_by=d.get("updated_by") or d["owner"])


@api_router.get("/builds", response_model=List[BuildOut])
async def list_builds(user: PublicUser = Depends(full_user)):
    owners = await team_owners(user)
    docs = await db.builds.find({"owner": {"$in": owners}}, {"_id": 0}).sort("saved_at", -1).to_list(2000)
    return [build_out(d, user.username) for d in docs]


@api_router.post("/builds", response_model=BuildOut)
async def create_build(body: BuildIn, user: PublicUser = Depends(full_user)):
    doc = {"id": uuid.uuid4().hex, "owner": user.username, **body.model_dump(), "customer": body.customer.strip(), "saved_at": datetime.now(timezone.utc).isoformat()}
    await db.builds.insert_one(dict(doc))
    return build_out(doc, user.username)


@api_router.put("/builds/{build_id}", response_model=BuildOut)
async def update_build(build_id: str, body: BuildIn, user: PublicUser = Depends(full_user)):
    d = await db.builds.find_one({"id": build_id}, {"_id": 0})
    if not d or not await team_owner_ok(user, d["owner"]):
        raise HTTPException(status_code=404, detail="Build not found")
    update = {**body.model_dump(), "customer": body.customer.strip(), "saved_at": datetime.now(timezone.utc).isoformat(), "updated_by": user.username}
    await db.builds.update_one({"id": build_id}, {"$set": update})
    return build_out({**d, **update}, user.username)


@api_router.delete("/builds/{build_id}")
async def delete_build(build_id: str, user: PublicUser = Depends(full_user)):
    res = await db.builds.delete_one({"id": build_id, "owner": user.username})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Build not found")
    return {"ok": True}


LEGAL = json.loads((ROOT_DIR / "legal_content.json").read_text())  # generated from frontend/src/legal.ts

LEGAL_CSS = """body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1C1C1E;max-width:720px;margin:0 auto;padding:24px 20px 48px;line-height:1.55}
h1{font-size:30px;margin:0 0 4px}.kicker{color:#2C5A48;font-weight:700;letter-spacing:2px;font-size:12px}.updated{color:#666;font-size:13px;margin-bottom:20px}
h2{font-size:17px;margin:24px 0 6px}p,li{margin:0 0 10px;font-size:15px}a{color:#2C5A48;font-weight:600}
label{display:block;font-weight:700;font-size:13px;letter-spacing:1px;margin:14px 0 6px}
input{width:100%;box-sizing:border-box;font-size:16px;padding:12px;border:1px solid #bbb;border-radius:10px}
button{margin-top:18px;width:100%;font-size:16px;font-weight:700;padding:14px;border:0;border-radius:999px;background:#B3261E;color:#fff;cursor:pointer}
.box{padding:14px 16px;border-radius:12px;margin:16px 0;font-weight:600}.ok{background:#E6F4EA;color:#1E5631}.err{background:#FCE8E6;color:#8C1D18}"""


def legal_shell(title: str, inner: str) -> str:
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Deck-It · {html.escape(title)}</title><style>{LEGAL_CSS}</style></head>
<body><div class="kicker">DECK-IT</div><h1>{html.escape(title)}</h1>{inner}</body></html>"""


def delete_page(message: str = "", ok: bool = False) -> str:
    box = f'<div class="box {"ok" if ok else "err"}">{html.escape(message)}</div>' if message else ""
    form = "" if ok else """<h2>Delete it here</h2>
<form method="post" action="delete-account" autocomplete="off">
<label for="u">USERNAME</label><input id="u" name="username" required maxlength="100" autocapitalize="none"/>
<label for="p">PASSWORD</label><input id="p" name="password" type="password" required maxlength="128"/>
<label style="font-weight:400;letter-spacing:0;font-size:15px"><input type="checkbox" name="confirm" value="yes" required style="width:auto;margin-right:8px"/>I understand my account and data will be permanently deleted.</label>
<button type="submit">Delete my account</button></form>
<p style="margin-top:16px">Forgot your password? Reset it from the Deck-It sign-in screen ("Forgot password"), then come back here.</p>"""
    return legal_shell("Delete your account", f"""{box}
<p>You can delete your Deck-It account and the data linked to it at any time, either in the app (Menu &rarr; Delete account) or with the form below.</p>
<h2>What gets deleted</h2>
<ul><li>Your sign-in details: username, password, name, email and business name.</li>
<li>Your saved builds, including customer names, and your team links and invites.</li>
<li>If you are a Leader, your team's price list.</li></ul>
<p>Deletion takes effect right away and can't be undone. Subscriptions bought through the App Store or Google Play are managed by Apple or Google: cancel them in your store account so you aren't billed again.</p>
{form}<p style="margin-top:28px"><a href="privacy">Privacy Policy</a> &middot; <a href="terms">Terms of Use</a></p>""")


@api_router.get("/store/play-icon.png")
async def play_store_icon():
    # 512x512 32-bit PNG of the app icon, for the Google Play listing.
    return FileResponse(ROOT_DIR / "play-store-icon-512.png", media_type="image/png", filename="deck-it-play-icon-512.png")


@api_router.get("/store/app-icon.png")
async def store_app_icon():
    # 1024x1024 app icon to upload as the app's logo in the publish settings.
    return FileResponse(ROOT_DIR / "app-icon-1024.png", media_type="image/png", filename="deck-it-app-icon-1024.png")


@api_router.get("/store/play-feature.png")
async def play_feature_graphic():
    # 1024x500 feature graphic for the Google Play listing.
    return FileResponse(ROOT_DIR / "play-feature-graphic-1024x500.png", media_type="image/png", filename="deck-it-play-feature-1024x500.png")


@api_router.get("/store/shots/{name}")
async def store_screenshot(name: str):
    # Google Play tablet screenshots (PNG) kept in backend/store_shots; only files in that folder are served.
    shots = ROOT_DIR / "store_shots"
    path = shots / name
    if path.suffix != ".png" or path.parent != shots or not path.is_file():
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(path, media_type="image/png", filename=f"deck-it-{name}")


@api_router.get("/legal/delete-account", response_class=HTMLResponse)
async def delete_account_page():
    # Public web link for account deletion requests (Google Play data-deletion requirement).
    return delete_page()


@api_router.post("/legal/delete-account", response_class=HTMLResponse)
async def delete_account_web(request: Request, username: str = Form("", max_length=100), password: str = Form("", max_length=128), confirm: str = Form("")):
    if confirm != "yes" or not username.strip() or not password:
        return HTMLResponse(delete_page("Enter your username and password and tick the box to confirm."), status_code=400)
    try:
        user = await verify_login(request, username, password)  # same brute-force lockout as the app's sign-in
    except HTTPException as e:
        return HTMLResponse(delete_page(e.detail if e.status_code == 429 else "Incorrect username or password."), status_code=e.status_code)
    if user.get("role") == "admin":
        return HTMLResponse(delete_page("The admin account can't be deleted here."), status_code=403)
    if not await soft_delete_user(user["username"], scrub=True):
        return HTMLResponse(delete_page("Account not found."), status_code=404)
    return delete_page("Your Deck-It account and its data have been deleted.", ok=True)


@api_router.get("/legal/{doc}", response_class=HTMLResponse)
async def legal_page(doc: str):
    # Public Terms / Privacy pages for App Store Connect and Google Play listings.
    d = LEGAL["docs"].get(doc)
    if not d:
        raise HTTPException(status_code=404, detail="Not found")
    e = html.escape
    other = "privacy" if doc == "terms" else "terms"
    body = "".join(f"<h2>{e(s['h'])}</h2>" + "".join(f"<p>{e(p)}</p>" for p in s["p"]) for s in d["sections"])
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Deck-It · {e(d['title'])}</title>
<style>body{{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1C1C1E;max-width:720px;margin:0 auto;padding:24px 20px 48px;line-height:1.55}}
h1{{font-size:30px;margin:0 0 4px}}.kicker{{color:#2C5A48;font-weight:700;letter-spacing:2px;font-size:12px}}.updated{{color:#666;font-size:13px;margin-bottom:20px}}
h2{{font-size:17px;margin:24px 0 6px}}p{{margin:0 0 10px;font-size:15px}}a{{color:#2C5A48;font-weight:600}}</style></head>
<body><div class="kicker">DECK-IT</div><h1>{e(d['title'])}</h1><div class="updated">Last updated {e(LEGAL['updated'])}</div>
<p>{e(d['intro'])}</p>{body}<p style="margin-top:28px"><a href="{other}">Read the {e(LEGAL['docs'][other]['title'])}</a> &middot; <a href="delete-account">Delete your account</a></p></body></html>"""


app.include_router(api_router)
app.include_router(payments.build_router(db, current_user, ACTIVE))

# ---------- Website files (web/dist), served at /api/web when this server is hosted on its own ----------
# Built pages: web/site (published copy made by `yarn build`); falls back to web/dist (left out of publishing).
_WEB_ROOT = ROOT_DIR.parent
WEB_DIST = Path(os.environ.get("WEB_DIST_DIR") or (_WEB_ROOT / "site" if (_WEB_ROOT / "site" / "index.html").is_file() else _WEB_ROOT / "dist")).resolve()


@app.get("/api/web", include_in_schema=False)
@app.get("/api/web/{path:path}", include_in_schema=False)
async def website(path: str = ""):
    index = WEB_DIST / "index.html"
    if not index.is_file():
        return HTMLResponse("<h1>Deck-It website isn't built yet</h1><p>Run <code>yarn build</code> in /app/web.</p>", status_code=503)
    target = (WEB_DIST / path).resolve()
    if path and target.is_file() and WEB_DIST in target.parents:
        cache = "public, max-age=31536000, immutable" if "/assets/" in f"/{path}" else "no-cache"
        return FileResponse(target, headers={"Cache-Control": cache})
    if path.startswith("assets/") or path == "favicon.png":
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(index, headers={"Cache-Control": "no-cache"})

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def start_index_build():
    app.state.index_task = asyncio.create_task(ensure_indexes())  # background: a big index build must not block boot
    await seed_admin()
    await seed_promos()
    await payments.sync_catalog_on_startup()
    # No more admin approval: requests still waiting become approved (the app then asks them to pay).
    await db.users.update_many({"access_request": "pending", **ACTIVE}, {"$set": {"tier": "full", "access_request": "approved"}})
    async for u in db.users.find({"uid": {"$exists": False}}, {"_id": 1}):  # backfill stable ids
        await db.users.update_one({"_id": u["_id"], "uid": {"$exists": False}}, {"$set": {"uid": uuid.uuid4().hex}})

@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()  # stop a build still running before its client closes
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
