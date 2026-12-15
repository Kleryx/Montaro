"""Plans, checkout, portal and the webhook that keeps subscriptions up to date.

What a subscription unlocks is decided in `modules/entitlements`, the only module that reads
`active_subscription`. No other module may import this one (ADR 0004, `test_never_gated.py`).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.billing import store, stripe_client
from montaro_api.modules.entitlements import plans as entitlement_plans
from montaro_api.modules.billing.schema import SUBSCRIPTIONS
from montaro_api.modules.billing.schemas import LEGACY_PLAN_IDS, Plan, PlanColumn, PlanId
from montaro_api.modules.billing.settings import BillingSettings

BENEFITS = ["supporter_badge", "beta_access"]
PLANS: list[Plan] = [
    Plan(id="plus_monthly", price_ron=19, interval="month", benefits=BENEFITS),
    Plan(id="plus_yearly", price_ron=149, interval="year", benefits=BENEFITS),
]
# Free trial of the first subscription (ADR 0004).
TRIAL_DAYS = 14
CATALOG: list[PlanColumn] = [
    PlanColumn(
        id=plan_id,
        features=entitlement_plans.features_of(plan_id),
        limits=entitlement_plans.limits_of(plan_id),
    )
    for plan_id in entitlement_plans.PLAN_ORDER
]
# Stripe statuses for which the subscription counts as active.
ACTIVE_STATUSES = frozenset({"active", "trialing"})


def _now() -> datetime:
    return datetime.now(UTC)


def _stripe_active(sub: Document | None) -> bool:
    if sub is None or sub.get("status") not in ACTIVE_STATUSES:
        return False
    end = sub.get("current_period_end")
    return end is None or bool(end > _now())


def _is_active(sub: Document | None) -> bool:
    """Plus bought on the web (Stripe) or in the App Store / Google Play (RevenueCat)."""
    return _stripe_active(sub) or store.store_active(sub)


async def subscription_of(db: Database, user_id: uuid.UUID) -> Document | None:
    return await db[SUBSCRIPTIONS].find_one({"user_id": user_id})


async def active_subscription(db: Database, user_id: uuid.UUID) -> Document | None:
    """The user's subscription if it is active or in its free trial, else `None`.

    The only entry point `entitlements` uses; the plan and what it unlocks live there. A Stripe
    subscription wins; otherwise a store one is returned with its plan and end in the Stripe
    fields, and `source` says where it was bought (`stripe`, `app_store`, `play_store`, ...).
    """
    sub = await subscription_of(db, user_id)
    if sub is None:
        return None
    if _stripe_active(sub):
        return {**sub, "source": "stripe"}
    if store.store_active(sub):
        bought = sub["store_subscription"]
        return {
            **sub,
            "source": bought.get("store"),
            "plan_id": bought.get("plan_id"),
            "status": bought.get("status"),
            "current_period_end": bought.get("expires_at"),
        }
    return None


def _return_url(state: str) -> str:
    base = get_settings().web_url.rstrip("/")
    return f"{base}/account?billing={state}"


async def checkout(
    db: Database, settings: BillingSettings, user_id: uuid.UUID, plan_id: PlanId
) -> str:
    stripe_client.require_api(settings)
    price_id = settings.price_id(plan_id)
    if not price_id:
        raise stripe_client.not_configured()
    sub = await subscription_of(db, user_id)
    if _is_active(sub):
        raise AppError("already_subscribed", 409, "You already have an active subscription.")
    return await stripe_client.create_checkout_session(
        settings,
        price_id=price_id,
        user_id=str(user_id),
        plan_id=plan_id,
        customer_id=sub.get("stripe_customer_id") if sub else None,
        trial_days=TRIAL_DAYS if sub is None else 0,
        success_url=_return_url("success"),
        cancel_url=_return_url("cancel"),
    )


async def portal(db: Database, settings: BillingSettings, user_id: uuid.UUID) -> str:
    stripe_client.require_api(settings)
    sub = await subscription_of(db, user_id)
    customer_id = sub.get("stripe_customer_id") if sub else None
    if not customer_id:
        raise AppError("no_subscription", 404, "You have no subscription to manage.")
    return await stripe_client.create_portal_session(
        settings, customer_id=customer_id, return_url=_return_url("portal")
    )


# --- webhook -----------------------------------------------------------------------------------


def _ts(value: Any) -> datetime | None:
    return datetime.fromtimestamp(value, UTC) if isinstance(value, int | float) else None


def _period_end(subscription: dict[str, Any]) -> datetime | None:
    """Stripe moved `current_period_end` from the subscription to its items in newer versions."""
    value = subscription.get("current_period_end")
    if value is None:
        items = (subscription.get("items") or {}).get("data") or []
        if items:
            value = items[0].get("current_period_end")
    return _ts(value)


def _plan_from(settings: BillingSettings, subscription: dict[str, Any]) -> str | None:
    plan = (subscription.get("metadata") or {}).get("plan_id")
    if plan in {p.id for p in PLANS}:
        return str(plan)
    if plan in LEGACY_PLAN_IDS:  # checkout started before the rename to Plus
        return LEGACY_PLAN_IDS[plan]
    items = (subscription.get("items") or {}).get("data") or []
    price = ((items[0].get("price") or {}).get("id")) if items else None
    for candidate in PLANS:
        if price and price == settings.price_id(candidate.id):
            return candidate.id
    return None


def _user_id(value: Any) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None


async def _find(
    db: Database,
    *,
    user_id: uuid.UUID | None = None,
    subscription_id: str | None = None,
    customer_id: str | None = None,
) -> Document | None:
    if subscription_id:
        found = await db[SUBSCRIPTIONS].find_one({"stripe_subscription_id": subscription_id})
        if found:
            return found
    if user_id:
        found = await db[SUBSCRIPTIONS].find_one({"user_id": user_id})
        if found:
            return found
    if customer_id:
        return await db[SUBSCRIPTIONS].find_one({"stripe_customer_id": customer_id})
    return None


async def _apply(
    db: Database,
    existing: Document | None,
    user_id: uuid.UUID | None,
    event_at: datetime,
    changes: dict[str, Any],
) -> None:
    """Writes `changes`, unless a newer event was already applied (events can arrive late)."""
    if existing is not None:
        last = existing.get("last_event_at")
        if last is not None and event_at < last:
            return
        await db[SUBSCRIPTIONS].update_one(
            {"_id": existing["_id"]},
            {"$set": {**changes, "last_event_at": event_at, "updated_at": _now()}},
        )
        return
    if user_id is None:
        return  # an event for a subscription we cannot tie to a user: nothing to record
    if await db[m.USERS].count_documents({"_id": user_id}, limit=1) == 0:
        return
    await db[SUBSCRIPTIONS].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": user_id,
            "stripe_customer_id": None,
            "stripe_subscription_id": None,
            "plan_id": None,
            "status": "incomplete",
            "current_period_end": None,
            **changes,
            "last_event_at": event_at,
            "updated_at": _now(),
        }
    )


async def handle_event(db: Database, settings: BillingSettings, event: dict[str, Any]) -> None:
    kind = event.get("type")
    obj = (event.get("data") or {}).get("object") or {}
    event_at = _ts(event.get("created")) or _now()

    if kind == "checkout.session.completed":
        if obj.get("mode") not in (None, "subscription"):
            return
        user_id = _user_id(
            obj.get("client_reference_id") or (obj.get("metadata") or {}).get("user_id")
        )
        subscription_id = obj.get("subscription")
        existing = await _find(
            db, user_id=user_id, subscription_id=subscription_id, customer_id=obj.get("customer")
        )
        status = (
            "active"
            if obj.get("payment_status") in ("paid", "no_payment_required")
            else "incomplete"
        )
        changes: dict[str, Any] = {
            "stripe_customer_id": obj.get("customer"),
            "stripe_subscription_id": subscription_id,
            "plan_id": (obj.get("metadata") or {}).get("plan_id"),
            "status": status,
        }
        await _apply(db, existing, user_id or (existing or {}).get("user_id"), event_at, changes)
    elif kind in ("customer.subscription.updated", "customer.subscription.deleted"):
        user_id = _user_id((obj.get("metadata") or {}).get("user_id"))
        existing = await _find(
            db, user_id=user_id, subscription_id=obj.get("id"), customer_id=obj.get("customer")
        )
        changes = {
            "stripe_customer_id": obj.get("customer"),
            "stripe_subscription_id": obj.get("id"),
            "plan_id": _plan_from(settings, obj) or (existing or {}).get("plan_id"),
            "status": "canceled"
            if kind.endswith("deleted")
            else str(obj.get("status") or "incomplete"),
            "current_period_end": _period_end(obj) or (existing or {}).get("current_period_end"),
        }
        await _apply(db, existing, user_id or (existing or {}).get("user_id"), event_at, changes)
    elif kind == "invoice.payment_failed":
        subscription_id = obj.get("subscription") or (
            ((obj.get("parent") or {}).get("subscription_details") or {}).get("subscription")
        )
        existing = await _find(db, subscription_id=subscription_id, customer_id=obj.get("customer"))
        if existing is not None:
            await _apply(db, existing, existing["user_id"], event_at, {"status": "past_due"})
