"""Personal data export: the user's packing lists, gear inventory and expiry reminders."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.gear.schema import GEAR_EXPIRY_NOTIFICATIONS, GEAR_INVENTORY, GEAR_LISTS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


def _id(value: Any) -> str | None:
    return None if value is None else str(value)


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    order = [("created_at", 1), ("_id", 1)]
    lists = [r async for r in db[GEAR_LISTS].find({"user_id": user_id}).sort(order)]
    inventory = [r async for r in db[GEAR_INVENTORY].find({"user_id": user_id}).sort(order)]
    reminders = [
        r
        async for r in db[GEAR_EXPIRY_NOTIFICATIONS]
        .find({"user_id": user_id})
        .sort([("notified_at", 1), ("_id", 1)])
    ]
    return {
        "gear_lists": [
            {
                "id": str(r["_id"]),
                "name": r["name"],
                "trail_id": _id(r["trail_id"]),
                "plan_id": _id(r["plan_id"]),
                "items": [
                    {
                        "id": str(i["id"]),
                        "name": i["name"],
                        "checked": i["checked"],
                        "inventory_item_id": _id(i["inventory_item_id"]),
                        "weight_g": i["weight_g"],
                    }
                    for i in r["items"]
                ],
                "created_at": _iso(r["created_at"]),
                "updated_at": _iso(r["updated_at"]),
            }
            for r in lists
        ],
        "gear_inventory": [
            {
                "id": str(r["_id"]),
                "name": r["name"],
                "category": r["category"],
                "weight_g": r["weight_g"],
                "notes": r["notes"],
                "expires_on": r["expires_on"],
                "created_at": _iso(r["created_at"]),
                "updated_at": _iso(r["updated_at"]),
            }
            for r in inventory
        ],
        "gear_expiry_notifications": [
            {
                "item_id": str(r["item_id"]),
                "threshold": r["threshold"],
                "expires_on": r["expires_on"],
                "notified_at": _iso(r["notified_at"]),
            }
            for r in reminders
        ],
    }
