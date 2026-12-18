"""Web subscriptions (Stripe Checkout) + phone subscription records (RevenueCat).

Web: $9.99/month Stripe subscription; status lives on the user record as `web_sub`.
Phone: the app reports its RevenueCat entitlement (`mobile_sub`, source "app"); a RevenueCat
webhook (Authorization header = RC_WEBHOOK_AUTH) records store-verified status (source "store").
"""
import json
import logging
import os
from datetime import datetime, timezone
from urllib.parse import urlparse

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger(__name__)
TAX_MODE = "full"
PAID = ("paid", "no_payment_required")
OPEN = ["pending", "failed", "expired"]
LOOKUP_KEY = "deckit_pro_monthly"
CATALOG = [
    {"emergent_product_id": "deckit_pro", "name": "Deck-It Pro", "tax_code": "txcd_10103001",
     "prices": [{"lookup_key": LOOKUP_KEY, "amount": 999, "currency": "usd", "interval": "month"}]},
]
CATALOG_IDS = {e["emergent_product_id"] for e in CATALOG}
ACTIVE_WEB = ("active", "trialing")
RC_ACTIVE_EVENTS = {"INITIAL_PURCHASE", "RENEWAL", "UNCANCELLATION", "PRODUCT_CHANGE", "NON_RENEWING_PURCHASE", "SUBSCRIPTION_EXTENDED", "TEMPORARY_ENTITLEMENT_GRANT", "CANCELLATION", "BILLING_ISSUE"}


def now():
    return datetime.now(timezone.utc)


def stripe_ready() -> None:
    key = os.environ.get("STRIPE_SECRET_KEY")
    if not key:
        raise HTTPException(503, "Payments are not configured yet")
    stripe.api_key = key


def web_active(u: dict) -> bool:
    return (u.get("web_sub") or {}).get("status") in ACTIVE_WEB


def mobile_active(u: dict) -> bool:
    m = u.get("mobile_sub") or {}
    if not m.get("active"):
        return False
    exp = m.get("expires_at")
    if not exp:
        return True
    try:
        return datetime.fromisoformat(exp.replace("Z", "+00:00")) > now()
    except ValueError:
        return True


def sync_catalog() -> None:
    products = {p.to_dict().get("metadata", {}).get("emergent_product_id"): p
                for p in stripe.Product.list(active=True).auto_paging_iter()}
    for entry in CATALOG:
        product = products.get(entry["emergent_product_id"]) or stripe.Product.create(
            name=entry["name"], tax_code=entry["tax_code"],
            metadata={"managed_by": "emergent", "emergent_product_id": entry["emergent_product_id"]})
        for p in entry["prices"]:
            found = stripe.Price.list(lookup_keys=[p["lookup_key"]], active=True, limit=1).data
            if found and found[0].product != product.id:
                logger.error("lookup_key %s held by another product", p["lookup_key"])
                continue
            if found and (found[0].unit_amount != p["amount"] or found[0].currency != p["currency"]):
                stripe.Price.modify(found[0].id, active=False)
                found = []
            if not found:
                kw = dict(product=product.id, unit_amount=p["amount"], currency=p["currency"],
                          lookup_key=p["lookup_key"], transfer_lookup_key=True)
                if p.get("interval"):
                    kw["recurring"] = {"interval": p["interval"]}
                stripe.Price.create(**kw)


async def sync_catalog_on_startup():
    if os.environ.get("STRIPE_MODE") == "live" or not os.environ.get("STRIPE_SECRET_KEY"):
        return
    stripe_ready()
    try:
        await run_in_threadpool(sync_catalog)
    except stripe.StripeError as e:
        logger.error("Stripe catalog sync failed: %s", e)


def create_session(kwargs: dict):
    if TAX_MODE == "full":
        try:
            return stripe.checkout.Session.create(**kwargs, managed_payments={"enabled": True})
        except stripe.InvalidRequestError as e:
            if "managed payments" not in str(e).lower() and "ineligible" not in str(e).lower():
                raise
    if TAX_MODE != "diy":
        if stripe.tax.Settings.retrieve().status == "active":
            return stripe.checkout.Session.create(**kwargs, automatic_tax={"enabled": True},
                                                  billing_address_collection="required")
        logger.warning("Stripe Tax is not set up (head office address in Stripe Tax settings); no tax charged")
    return stripe.checkout.Session.create(**kwargs)


def _ts(v) -> str | None:
    return datetime.fromtimestamp(v, timezone.utc).isoformat() if v else None


def _sub_fields(sub: dict) -> dict:
    end = sub.get("current_period_end")
    if not end:  # newer API versions keep the period on the item
        items = (sub.get("items") or {}).get("data") or []
        end = items[0].get("current_period_end") if items else None
    return {"web_sub.status": sub.get("status"), "web_sub.subscription_id": sub.get("id"),
            "web_sub.customer_id": sub.get("customer"), "web_sub.current_period_end": _ts(end),
            "web_sub.cancel_at_period_end": bool(sub.get("cancel_at_period_end")), "web_sub.updated_at": now().isoformat()}


class CheckoutIn(BaseModel):
    return_url: str = Field(max_length=500)  # the website's base URL (success/cancel pages live under it)


class PortalIn(BaseModel):
    return_url: str = Field(max_length=500)


class MobileSubIn(BaseModel):
    active: bool
    expires_at: str | None = Field(default=None, max_length=40)
    product: str = Field(default="", max_length=120)


def build_router(db, current_user, active_filter: dict) -> APIRouter:
    router = APIRouter(prefix="/api")

    def check_return(url: str, request: Request) -> str:
        # The return page must be on the host the request came from (no open redirect). Behind the
        # ingress the public host arrives in Origin / X-Forwarded-Host / Host, not request.url.
        host = urlparse(url).hostname
        seen = [request.url.hostname, request.headers.get("host", ""), request.headers.get("x-forwarded-host", ""), urlparse(request.headers.get("origin", "")).hostname or ""]
        allowed = {h.split(",")[0].strip().split(":")[0] for h in seen if h}
        allowed |= {h.strip() for h in os.environ.get("WEB_APP_HOSTS", "").split(",") if h.strip()}
        if not host or host not in allowed or urlparse(url).scheme not in ("http", "https"):
            raise HTTPException(400, "Invalid return_url")
        return url if url.endswith("/") else url + "/"

    async def user_doc(username: str) -> dict:
        d = await db.users.find_one({"username": username, **active_filter}, {"_id": 0, "password_hash": 0})
        if not d:
            raise HTTPException(404, "Account not found")
        return d

    async def mark_paid(s: dict) -> None:
        res = await db.payment_transactions.update_one(
            {"session_id": s["id"], "payment_status": {"$in": OPEN}},
            {"$set": {"status": "completed", "payment_status": "paid", "stripe_customer_id": s.get("customer"),
                      "stripe_subscription_id": s.get("subscription"), "subscription_status": "active" if s.get("subscription") else None,
                      "stripe_payment_intent_id": s.get("payment_intent"), "updated_at": now()}})
        if not res.modified_count:
            return
        tx = await db.payment_transactions.find_one({"session_id": s["id"]}, {"_id": 0, "username": 1})
        if not tx:
            return
        fields = {"web_sub.status": "active", "web_sub.subscription_id": s.get("subscription"),
                  "web_sub.customer_id": s.get("customer"), "web_sub.updated_at": now().isoformat(), "pending_payment": False}
        try:
            if s.get("subscription"):
                sub = await run_in_threadpool(stripe.Subscription.retrieve, s["subscription"])
                fields.update(_sub_fields(sub.to_dict()))
        except stripe.StripeError:
            pass
        await db.users.update_one({"username": tx["username"]}, {"$set": fields})

    @router.get("/payments/plans")
    async def plans():
        p = CATALOG[0]["prices"][0]
        return {"lookup_key": p["lookup_key"], "amount_cents": p["amount"], "currency": p["currency"], "interval": p["interval"], "name": CATALOG[0]["name"]}

    @router.get("/payments/subscription")
    async def my_subscription(user=Depends(current_user)):
        d = await user_doc(user.username)
        w, m = d.get("web_sub") or {}, d.get("mobile_sub") or {}
        return {"web": {"active": web_active(d), "status": w.get("status") or "", "current_period_end": w.get("current_period_end"),
                        "cancel_at_period_end": bool(w.get("cancel_at_period_end")), "has_customer": bool(w.get("customer_id"))},
                "mobile": {"active": mobile_active(d), "expires_at": m.get("expires_at"), "source": m.get("source", "")},
                "fee_exempt": user.fee_exempt}

    @router.post("/payments/checkout")
    async def checkout(body: CheckoutIn, request: Request, user=Depends(current_user)):
        base = check_return(body.return_url, request)
        if user.tier != "full":
            raise HTTPException(403, "Choose a Leader or Member account first")
        if user.fee_exempt:
            raise HTTPException(409, "Your account doesn't need a subscription")
        d = await user_doc(user.username)
        if web_active(d):
            raise HTTPException(409, "You already have an active web subscription")
        stripe_ready()
        prices = (await run_in_threadpool(stripe.Price.list, lookup_keys=[LOOKUP_KEY], active=True, limit=1, expand=["data.product"])).data
        if not prices or prices[0].product.metadata.get("emergent_product_id") not in CATALOG_IDS:
            raise HTTPException(503, "Subscription plan isn't ready yet")
        price = prices[0]
        meta = {"username": user.username, "uid": user.uid, "lookup_key": LOOKUP_KEY}
        kw = dict(line_items=[{"price": price.id, "quantity": 1}], mode="subscription",
                  success_url=f"{base}payment/success?session_id={{CHECKOUT_SESSION_ID}}",
                  cancel_url=f"{base}payment/cancel", metadata=meta, subscription_data={"metadata": meta},
                  client_reference_id=user.uid or user.username)
        cust = (d.get("web_sub") or {}).get("customer_id")
        if cust:
            kw["customer"] = cust
        elif d.get("email"):
            kw["customer_email"] = d["email"]
        session = await run_in_threadpool(create_session, kw)
        await db.payment_transactions.insert_one({
            "session_id": session.id, "user_id": user.uid, "username": user.username, "lookup_key": LOOKUP_KEY,
            "amount_cents": price.unit_amount or 0, "currency": price.currency,
            "status": "initiated", "payment_status": "pending", "created_at": now(), "updated_at": now()})
        return {"checkout_url": session.url, "session_id": session.id}

    @router.get("/payments/status/{session_id}")
    async def payment_status(session_id: str):
        record = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        if not record:
            raise HTTPException(404, "Payment not found")
        if record["payment_status"] in OPEN:
            stripe_ready()
            try:
                s = await run_in_threadpool(stripe.checkout.Session.retrieve, session_id)
                if s.payment_status in PAID:
                    await mark_paid(s.to_dict())
                    record = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
            except stripe.StripeError:
                pass
        return {k: record[k] for k in ("session_id", "status", "payment_status")}

    async def my_stripe_sub(username: str) -> str:
        d = await user_doc(username)
        sid = (d.get("web_sub") or {}).get("subscription_id")
        if not sid:
            raise HTTPException(404, "No web subscription")
        return sid

    @router.post("/payments/cancel")
    async def cancel(user=Depends(current_user)):
        sid = await my_stripe_sub(user.username)
        stripe_ready()
        sub = await run_in_threadpool(stripe.Subscription.modify, sid, cancel_at_period_end=True)
        await db.users.update_one({"username": user.username}, {"$set": _sub_fields(sub.to_dict())})
        return await my_subscription(user)

    @router.post("/payments/resume")
    async def resume(user=Depends(current_user)):
        sid = await my_stripe_sub(user.username)
        stripe_ready()
        sub = await run_in_threadpool(stripe.Subscription.modify, sid, cancel_at_period_end=False)
        await db.users.update_one({"username": user.username}, {"$set": _sub_fields(sub.to_dict())})
        return await my_subscription(user)

    @router.post("/payments/portal")
    async def portal(body: PortalIn, request: Request, user=Depends(current_user)):
        base = check_return(body.return_url, request)
        d = await user_doc(user.username)
        cust = (d.get("web_sub") or {}).get("customer_id")
        if not cust:
            raise HTTPException(404, "No web subscription")
        stripe_ready()

        def make():
            try:
                return stripe.billing_portal.Session.create(customer=cust, return_url=base + "account")
            except stripe.InvalidRequestError as e:
                if "configuration" not in str(e).lower():
                    raise
                stripe.billing_portal.Configuration.create(
                    business_profile={"headline": "Deck-It subscription"},
                    features={"payment_method_update": {"enabled": True}, "invoice_history": {"enabled": True},
                              "subscription_cancel": {"enabled": True, "mode": "at_period_end"}})
                return stripe.billing_portal.Session.create(customer=cust, return_url=base + "account")
        s = await run_in_threadpool(make)
        return {"url": s.url}

    @router.post("/stripe/webhook")
    async def stripe_webhook(request: Request):
        stripe_ready()
        payload, secret = await request.body(), os.environ.get("STRIPE_WEBHOOK_SECRET")
        try:
            if secret:
                event = stripe.Webhook.construct_event(payload, request.headers.get("stripe-signature", ""), secret)
            else:
                event = await run_in_threadpool(stripe.Event.retrieve, json.loads(payload)["id"])
        except (ValueError, KeyError, TypeError, stripe.SignatureVerificationError, stripe.InvalidRequestError):
            raise HTTPException(400, "Invalid event")
        event = event.to_dict()
        obj, t = event["data"]["object"], event["type"]
        if t in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
            if obj.get("payment_status") in PAID:
                await mark_paid(obj)
        elif t in ("checkout.session.async_payment_failed", "checkout.session.expired"):
            state = "failed" if t.endswith("failed") else "expired"
            await db.payment_transactions.update_one(
                {"session_id": obj["id"], "payment_status": {"$ne": "paid"}},
                {"$set": {"status": state, "payment_status": state, "updated_at": now()}})
        elif t in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
            await db.payment_transactions.update_many(
                {"stripe_subscription_id": obj["id"]}, {"$set": {"subscription_status": obj["status"], "updated_at": now()}})
            uname = (obj.get("metadata") or {}).get("username")
            q = {"web_sub.subscription_id": obj["id"]}
            if t == "customer.subscription.created" and uname:
                q = {"username": uname}
            await db.users.update_one(q, {"$set": _sub_fields(obj)})
        elif t == "charge.refunded":
            state = "refunded" if obj.get("refunded") else "partially_refunded"
            await db.payment_transactions.update_one(
                {"stripe_payment_intent_id": obj.get("payment_intent")},
                {"$set": {"status": state, "payment_status": state, "updated_at": now()}})
        return {"received": True}

    # ----- Phone (RevenueCat) subscription status -----
    @router.post("/auth/mobile-subscription")
    async def report_mobile(body: MobileSubIn, user=Depends(current_user)):
        # The phone app reports its store entitlement; once the store webhook has confirmed a
        # status, app reports no longer override it.
        d = await user_doc(user.username)
        if (d.get("mobile_sub") or {}).get("source") == "store":
            return {"ok": True, "source": "store"}
        await db.users.update_one({"username": user.username}, {"$set": {"mobile_sub": {
            "active": body.active, "expires_at": body.expires_at, "product": body.product,
            "source": "app", "updated_at": now().isoformat()}}})
        return {"ok": True, "source": "app"}

    @router.post("/revenuecat/webhook")
    async def revenuecat_webhook(request: Request):
        secret = os.environ.get("RC_WEBHOOK_AUTH")
        if not secret:
            raise HTTPException(503, "RevenueCat webhook isn't set up")
        auth = request.headers.get("authorization", "")
        if auth not in (secret, f"Bearer {secret}"):
            raise HTTPException(401, "Unauthorized")
        try:
            ev = (await request.json())["event"]
        except (ValueError, KeyError, TypeError):
            raise HTTPException(400, "Invalid event")
        ids = [ev.get("app_user_id") or "", *(ev.get("aliases") or [])]
        uid = next((i[len("deckit_"):] for i in ids if isinstance(i, str) and i.startswith("deckit_")), None)
        if not uid:
            return {"received": True}
        t = ev.get("type", "")
        exp = _ts((ev.get("expiration_at_ms") or 0) / 1000) if ev.get("expiration_at_ms") else None
        if t in RC_ACTIVE_EVENTS:
            active = True if not exp else datetime.fromisoformat(exp) > now()
        elif t == "EXPIRATION":
            active = False
        else:
            return {"received": True}
        await db.users.update_one({"uid": uid}, {"$set": {"mobile_sub": {
            "active": active, "expires_at": exp, "product": ev.get("product_id", ""), "source": "store",
            "event": t, "updated_at": now().isoformat()}}})
        return {"received": True}

    return router
