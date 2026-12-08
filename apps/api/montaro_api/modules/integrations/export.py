"""Personal data export: the connections (never the tokens) and the imported activity ids."""

import uuid
from typing import Any

from montaro_api.core.db import Database
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS, INTEGRATION_IMPORTS


def _iso(value: Any) -> str | None:
    return None if value is None else str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    connections = [
        c
        async for c in db[INTEGRATION_CONNECTIONS]
        .find({"user_id": user_id})
        .sort([("created_at", 1), ("_id", 1)])
    ]
    imports = [
        i
        async for i in db[INTEGRATION_IMPORTS]
        .find({"user_id": user_id})
        .sort([("imported_at", 1), ("_id", 1)])
    ]
    return {
        "integration_connections": [
            {
                "provider": c["provider"],
                "external_user_id": c["external_user_id"],
                "scopes": c["scopes"],
                "status": c["status"],
                "last_sync_at": _iso(c["last_sync_at"]),
                "last_error": c["last_error"],
                "created_at": _iso(c["created_at"]),
            }
            for c in connections
        ],
        "integration_imports": [
            {
                "provider": i["provider"],
                "external_id": i["external_id"],
                "activity_id": str(i["activity_id"]),
                "imported_at": _iso(i["imported_at"]),
            }
            for i in imports
        ],
    }
