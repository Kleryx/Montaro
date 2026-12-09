"""The Garmin notification address: activity-file pings and deregistrations.

Garmin does not sign its notifications, so the registered address carries a shared secret
(`?token=<MONTARO_INTEGRATIONS_GARMIN_WEBHOOK_TOKEN>`), checked in constant time before anything
is read. A ping only queues an import job; a deregistration marks the connection `revoked`.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.integrations.queue import Enqueue, get_enqueue
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS
from montaro_api.modules.integrations.tokens import not_configured
from montaro_api.modules.integrations_garmin.courses import CourseIn, CourseOut, send_course
from montaro_api.modules.integrations_garmin.provider import (
    PROVIDER,
    parse_deregistrations,
    parse_pings,
    token_matches,
)

router = APIRouter(prefix="/integrations/garmin", tags=["integrations_garmin"])
log = get_logger("montaro.integrations.garmin")

Db = Annotated[Database, Depends(get_db)]
EnqueueDep = Annotated[Enqueue, Depends(get_enqueue)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.post("/events", responses={401: {"description": "unauthorized"}})
async def events(
    request: Request,
    db: Db,
    enqueue: EnqueueDep,
    token: Annotated[str | None, Query(max_length=500)] = None,
) -> dict[str, int]:
    if not PROVIDER.is_configured():
        raise not_configured()
    if not token_matches(token):
        raise AppError("unauthorized", 401, "The webhook secret is not valid.")
    body = await request.body()
    queued = 0
    for event in parse_pings(body, PROVIDER.settings.api_url):
        doc = await db[INTEGRATION_CONNECTIONS].find_one(
            {"provider": "garmin", "external_user_id": event.external_user_id}
        )
        if doc is None or doc["status"] == "revoked":
            continue  # an account that is not connected (any more)
        await enqueue("import_external_activity", str(doc["_id"]), event.external_id)
        queued += 1
    revoked = 0
    for user_id in parse_deregistrations(body):
        result = await db[INTEGRATION_CONNECTIONS].update_one(
            {"provider": "garmin", "external_user_id": user_id, "status": {"$ne": "revoked"}},
            {"$set": {"status": "revoked", "last_error": None}},
        )
        revoked += result.modified_count
    log.info("garmin_notification", queued=queued, revoked=revoked)
    return {"queued": queued, "revoked": revoked}


@router.post(
    "/courses",
    response_model=CourseOut,
    status_code=201,
    responses={
        409: {"description": "not_connected or reconnect_required"},
        502: {"description": "provider_unavailable"},
        503: {"description": "provider_not_configured"},
    },
)
async def create_course(payload: CourseIn, db: Db, user: User) -> CourseOut:
    """Sends a trail (`trail_slug`) or one of the user's plans (`plan_id`) to Garmin Connect."""
    return await send_course(db, user.id, payload)
