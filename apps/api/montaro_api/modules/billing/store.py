"""Store subscriptions (App Store, Google Play) through RevenueCat, next to the Stripe one.

The mobile app logs in to RevenueCat with the Montaro user id, so `app_user_id` is that id. The
state of the store purchase is kept in `store_subscription` of the same `subscriptions` document
as Stripe: a purchase on either side gives the same Plus everywhere (`active_subscription`).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.modules.billing import revenuecat_client
from montaro_api.modules.billing.schema import SUBSCRIPTIONS
from montaro_api.modules.billing.settings import BillingSettings

STORES = {
    "app_store": "app_store",
    "mac_app_store": "app_store",
    "play_store": "play_store",
    "amazon": "amazon",
    "stripe": "stripe",
    "promotional": "promotional",
}


def _now() -> datetime:
    return datetime.now(UTC)


def _date(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def store_state(settings: BillingSettings, subscriber: dict[str, Any]) -> dict[str, Any] | None:
    """The Plus entitlement of a RevenueCat subscriber as `store_subscription`, or `None`."""
    entitlement = (subscriber.get("entitlements") or {}).get(settings.revenuecat_entitlement_id)
    if not isinstance(entitlement, dict):
        return None
    product_id = entitlement.get("product_identifier")
    details = (subscriber.get("subscriptions") or {}).get(product_id) or {}
    expires_at = _date(entitlement.get("expires_date"))
    active = expires_at is None or expires_at > _now()
    if not active:
        status = "expired"
    elif details.get("period_type") == "trial":
        status = "trialing"
    else:
        status = "active"
    return {
        "store": STORES.get(str(details.get("store") or ""), "unknown"),
        "product_id": product_id,
        "plan_id": settings.store_plan(product_id),
        "status": status,
        "expires_at": expires_at,
        "will_renew": details.get("unsubscribe_detected_at") is None,
        "billing_issue": details.get("billing_issues_detected_at") is not None,
        "sandbox": bool(details.get("is_sandbox", False)),
        "synced_at": _now(),
    }


def store_active(sub: Document | None) -> bool:
    store = (sub or {}).get("store_subscription")
    if not isinstance(store, dict) or store.get("status") not in ("active", "trialing"):
        return False
    end = store.get("expires_at")
    return end is None or bool(end > _now())


async def sync_user(db: Database, settings: BillingSettings, user_id: uuid.UUID) -> Document | None:
    """Reads the user's store purchase from RevenueCat and writes it; returns the document."""
    subscriber = await revenuecat_client.get_subscriber(settings, str(user_id))
    state = store_state(settings, subscriber)
    existing = await db[SUBSCRIPTIONS].find_one({"user_id": user_id})
    if existing is None:
        if state is None:
            return None
        if await db[m.USERS].count_documents({"_id": user_id, "deleted_at": None}, limit=1) == 0:
            return None
        doc = {
            "_id": uuid.uuid4(),
            "user_id": user_id,
            "stripe_customer_id": None,
            "stripe_subscription_id": None,
            "plan_id": None,
            "status": "none",
            "current_period_end": None,
            "last_event_at": None,
            "store_subscription": state,
            "updated_at": _now(),
        }
        await db[SUBSCRIPTIONS].insert_one(doc)
        return doc
    await db[SUBSCRIPTIONS].update_one(
        {"_id": existing["_id"]},
        {"$set": {"store_subscription": state, "updated_at": _now()}},
    )
    return {**existing, "store_subscription": state}


def _user_ids(event: dict[str, Any]) -> list[uuid.UUID]:
    """Every Montaro user an event is about; anonymous RevenueCat ids are skipped."""
    raw: list[Any] = [event.get("app_user_id"), event.get("original_app_user_id")]
    for key in ("aliases", "transferred_from", "transferred_to"):
        value = event.get(key)
        if isinstance(value, list):
            raw.extend(value)
    found: list[uuid.UUID] = []
    for value in raw:
        try:
            user_id = uuid.UUID(str(value))
        except ValueError:
            continue
        if user_id not in found:
            found.append(user_id)
    return found


async def handle_webhook(db: Database, settings: BillingSettings, body: dict[str, Any]) -> int:
    """Syncs again every user the event names (a transfer names both sides); returns how many."""
    event = body.get("event")
    if not isinstance(event, dict):
        return 0
    users = _user_ids(event)
    for user_id in users:
        await sync_user(db, settings, user_id)
    return len(users)
