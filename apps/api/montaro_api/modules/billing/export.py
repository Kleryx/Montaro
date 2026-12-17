"""Personal data export: the subscription (plan, status, period end), web and store."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.billing.schema import SUBSCRIPTIONS


def _iso(value: Any) -> str | None:
    return None if value is None else str(value.isoformat().replace("+00:00", "Z"))


def _store(value: Any) -> dict[str, Any] | None:
    if not isinstance(value, dict):
        return None
    return {
        "store": value.get("store"),
        "product_id": value.get("product_id"),
        "plan_id": value.get("plan_id"),
        "status": value.get("status"),
        "expires_at": _iso(value.get("expires_at")),
        "will_renew": value.get("will_renew"),
    }


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    sub = await db[SUBSCRIPTIONS].find_one({"user_id": user_id})
    if sub is None:
        return {"subscription": None}
    return {
        "subscription": {
            "plan_id": sub.get("plan_id"),
            "status": sub["status"],
            "stripe_customer_id": sub.get("stripe_customer_id"),
            "stripe_subscription_id": sub.get("stripe_subscription_id"),
            "current_period_end": _iso(sub.get("current_period_end")),
            "store_subscription": _store(sub.get("store_subscription")),
            "updated_at": _iso(sub["updated_at"]),
        }
    }
