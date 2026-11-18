import asyncio
import re
from contextlib import suppress
from fastapi import FastAPI, APIRouter, Query, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
import jwt
from jwt.exceptions import InvalidTokenError
from pwdlib import PasswordHash
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel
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

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# One entry per collection: every field a route filters, sorts or dedupes on. Add the index in the same edit as the query.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("timestamp", DESCENDING)], name="timestamp_desc"),
    ],
    "users": [
        IndexModel([("username", ASCENDING)], name="username", unique=True),
    ],
}

# ---------- Auth (JWT bearer, username + password) ----------
JWT_SECRET_KEY = os.environ["JWT_SECRET_KEY"]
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


class PublicUser(BaseModel):
    username: str
    role: str
    tier: str  # "full" or "guest"
    access_request: str  # "none" | "pending" | "approved" | "denied" | "revoked"
    notice: str = ""  # "granted" until the user dismisses the "you now have full access" banner


def to_public(u: dict) -> PublicUser:
    admin = u.get("role") == "admin"
    return PublicUser(
        username=u["username"],
        role=u.get("role", "user"),
        tier="full" if admin else u.get("tier", "guest"),
        access_request=u.get("access_request", "none"),
        notice=u.get("notice", ""),
    )


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=120)
    business: str = Field(default="", max_length=120)
    username: str = Field(min_length=3, max_length=40)
    password: str = Field(min_length=6, max_length=128)
    access: str = Field(pattern="^(guest|full)$")


class AccessRequest(BaseModel):
    username: str
    name: str
    email: str
    business: str
    created_at: str


def create_access_token(username: str, role: str, created_at: str) -> str:
    # "cid" pins the token to this exact account record, so a re-registered username can't reuse an old token.
    now = datetime.now(timezone.utc)
    payload = {"sub": username, "cid": created_at, "role": role, "iat": now, "exp": now + timedelta(minutes=JWT_EXPIRE_MINUTES)}
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)


async def seed_admin() -> None:
    # Idempotent: only inserts when the admin does not exist yet.
    if await db.users.find_one({"username": ADMIN_USERNAME}) is None:
        await db.users.insert_one({
            "username": ADMIN_USERNAME,
            "password_hash": password_hash.hash(ADMIN_PASSWORD),
            "role": "admin",
            "tier": "full",
            "access_request": "none",
            "disabled": False,
            "created_at": datetime.now(timezone.utc).isoformat(),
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
    if not user or user.get("disabled", False) or user.get("created_at") != cid:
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

@api_router.post("/auth/login", response_model=Token)
async def login(form: OAuth2PasswordRequestForm = Depends()):
    user = await db.users.find_one({"username": form.username.strip()})
    stored = user["password_hash"] if user else DUMMY_HASH
    valid = password_hash.verify(form.password, stored)
    if not user or not valid or user.get("disabled", False):
        raise HTTPException(status_code=401, detail="Incorrect username or password", headers={"WWW-Authenticate": "Bearer"})
    pub = to_public(user)
    return Token(access_token=create_access_token(pub.username, pub.role, user.get("created_at", "")), **pub.model_dump())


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
    doc = {
        "username": username,
        "password_hash": password_hash.hash(body.password),
        "role": "user",
        "tier": "guest",  # full access only after admin approval
        "access_request": "pending" if body.access == "full" else "none",
        "name": body.name.strip(),
        "email": email,
        "business": body.business.strip(),
        "disabled": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        await db.users.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Username already taken")
    pub = to_public(doc)
    return Token(access_token=create_access_token(pub.username, pub.role, doc["created_at"]), **pub.model_dump())


@api_router.get("/admin/requests", response_model=List[AccessRequest])
async def list_requests(_: PublicUser = Depends(admin_user)):
    docs = await db.users.find({"access_request": "pending"}, {"_id": 0, "username": 1, "name": 1, "email": 1, "business": 1, "created_at": 1}).sort("created_at", 1).to_list(500)
    return [AccessRequest(**{"business": "", **d}) for d in docs]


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


@api_router.get("/admin/users", response_model=List[ManagedUser])
async def list_users(_: PublicUser = Depends(admin_user)):
    docs = await db.users.find(
        {"role": {"$ne": "admin"}, "deleted": {"$ne": True}},
        {"_id": 0, "username": 1, "name": 1, "email": 1, "business": 1, "tier": 1, "access_request": 1, "created_at": 1},
    ).sort("created_at", -1).to_list(1000)
    return [ManagedUser(**{"name": "", "email": "", "business": "", "tier": "guest", "access_request": "none", "created_at": "", **d}) for d in docs]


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


@api_router.delete("/admin/users/{username}")
async def delete_user(username: str, _: PublicUser = Depends(admin_user)):
    # Soft delete: keep the record, block sign-in, and free the username for reuse.
    username = username.strip().lower()
    now = datetime.now(timezone.utc).isoformat()
    res = await db.users.update_one(
        {"username": username, "role": {"$ne": "admin"}, "deleted": {"$ne": True}},
        {"$set": {"username": f"{username}#deleted-{uuid.uuid4().hex[:8]}", "deleted_username": username, "deleted": True, "disabled": True, "access_request": "none", "deleted_at": now}},
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")
    return {"username": username, "deleted": True}


@api_router.post("/auth/notice/ack", response_model=PublicUser)
async def ack_notice(user: PublicUser = Depends(current_user)):
    await db.users.update_one({"username": user.username}, {"$set": {"notice": ""}})
    return user.model_copy(update={"notice": ""})


@api_router.get("/auth/me", response_model=PublicUser)
async def me(user: PublicUser = Depends(current_user)):
    return user

# Include the router in the main app
app.include_router(api_router)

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

@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()  # stop a build still running before its client closes
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
