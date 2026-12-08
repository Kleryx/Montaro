"""Strava webhook events: parsing and their effects on connections and imported activities."""

import json
import uuid
from dataclasses import dataclass, field
from typing import Any

from pydantic import ValidationError

from montaro_api.core.db import Database
from montaro_api.core.logging import get_logger
from montaro_api.modules.activities import service as activities_service
from montaro_api.modules.activities.schema import ACTIVITIES, ACTIVITY_TRACKS
from montaro_api.modules.activities.schemas import ActivityPatch
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS, INTEGRATION_IMPORTS
from montaro_api.modules.integrations_strava.mapping import montaro_type

log = get_logger("montaro.integrations.strava")


@dataclass(frozen=True)
class StravaEvent:
    object_type: str
    object_id: str
    aspect_type: str
    owner_id: str
    updates: dict[str, Any] = field(default_factory=dict)


def parse_events(body: bytes) -> list[StravaEvent]:
    """The event of a delivery (one per request); malformed bodies give an empty list."""
    try:
        raw = json.loads(body)
    except ValueError:
        return []
    if not isinstance(raw, dict):
        return []
    try:
        event = StravaEvent(
            object_type=str(raw["object_type"]),
            object_id=str(raw["object_id"]),
            aspect_type=str(raw["aspect_type"]),
            owner_id=str(raw["owner_id"]),
            updates=raw["updates"] if isinstance(raw.get("updates"), dict) else {},
        )
    except KeyError:
        return []
    return [event]


async def apply_event(db: Database, event: StravaEvent) -> str:
    """Applies an `update`, `delete` or `deauthorize` event. Returns what happened, for the log.

    `create` events are not handled here: they are queued as import jobs by the route.
    """
    conn = await db[INTEGRATION_CONNECTIONS].find_one(
        {"provider": "strava", "external_user_id": event.owner_id}
    )
    if conn is None:
        return "unknown_account"
    if event.object_type == "athlete":
        if event.updates.get("authorized") == "false":
            await db[INTEGRATION_CONNECTIONS].update_one(
                {"_id": conn["_id"]}, {"$set": {"status": "revoked", "last_error": None}}
            )
            return "revoked"
        return "ignored"
    if event.object_type != "activity" or event.aspect_type not in ("update", "delete"):
        return "ignored"
    # Only an activity imported for this very connection's user can be touched.
    imported = await db[INTEGRATION_IMPORTS].find_one(
        {"provider": "strava", "external_id": event.object_id, "user_id": conn["user_id"]}
    )
    if imported is None:
        return "not_imported"
    activity = await db[ACTIVITIES].find_one(
        {"_id": imported["activity_id"], "user_id": conn["user_id"], "source": "strava"}, {"_id": 1}
    )
    if activity is None:
        return "not_imported"
    if event.aspect_type == "delete":
        await db[ACTIVITIES].delete_one({"_id": activity["_id"]})
        await db[ACTIVITY_TRACKS].delete_one({"activity_id": activity["_id"]})
        return "deleted"
    return await _update(db, conn["user_id"], activity["_id"], event.updates)


async def _update(
    db: Database, user_id: uuid.UUID, activity_id: uuid.UUID, updates: dict[str, Any]
) -> str:
    changes: dict[str, Any] = {}
    if isinstance(updates.get("title"), str) and updates["title"].strip():
        changes["name"] = " ".join(updates["title"].split())[:120]
    if isinstance(updates.get("type"), str):
        changes["type"] = montaro_type(updates["type"])
    if not changes:
        return "ignored"
    try:
        patch = ActivityPatch(**changes)
        await activities_service.update(db, user_id, activity_id, patch, "ro")
    except ValidationError:
        log.warning("strava_update_invalid")
        return "ignored"
    return "updated"


__all__ = ["StravaEvent", "apply_event", "parse_events"]
