"""Personal data export: the subscription history (plan, status, period end)."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.billing.schema import SUBSCRIPTIONS


def _iso(value: Any) -> str | None:
    return None if value is None else str(value.isoformat().replace("+00:00", "Z"))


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
            "updated_at": _iso(sub["updated_at"]),
        }
    }
