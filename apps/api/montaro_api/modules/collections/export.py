"""Personal data export: the user's collections with the ids of their items."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.collections.schema import COLLECTIONS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    rows = [
        r
        async for r in db[COLLECTIONS]
        .find({"user_id": user_id})
        .sort([("created_at", 1), ("_id", 1)])
    ]
    return {
        "collections": [
            {
                "id": str(r["_id"]),
                "name": r["name"],
                "description": r["description"],
                "visibility": r["visibility"],
                "items": [
                    {"type": item["type"], "id": str(item["id"]), "position": index}
                    for index, item in enumerate(r["items"])
                ],
                "created_at": _iso(r["created_at"]),
                "updated_at": _iso(r["updated_at"]),
            }
            for r in rows
        ]
    }
