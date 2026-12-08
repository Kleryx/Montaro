"""The Strava webhook: the subscription handshake and the events.

Strava does not sign events, so the callback address carries the shared secret
(`?token=<MONTARO_INTEGRATIONS_STRAVA_WEBHOOK_VERIFY_TOKEN>`), checked in constant time. Strava
expects an answer within two seconds, so `create` events are only queued; the other events are
small database updates done inline.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.modules.integrations.queue import Enqueue, get_enqueue
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS
from montaro_api.modules.integrations.tokens import not_configured
from montaro_api.modules.integrations_strava.events import apply_event, parse_events
from montaro_api.modules.integrations_strava.provider import PROVIDER, token_matches

router = APIRouter(prefix="/integrations/strava", tags=["integrations_strava"])
log = get_logger("montaro.integrations.strava")

Db = Annotated[Database, Depends(get_db)]
EnqueueDep = Annotated[Enqueue, Depends(get_enqueue)]


@router.get("/events", responses={403: {"description": "forbidden"}})
async def handshake(
    mode: Annotated[str | None, Query(alias="hub.mode")] = None,
    challenge: Annotated[str | None, Query(alias="hub.challenge", max_length=500)] = None,
    verify_token: Annotated[str | None, Query(alias="hub.verify_token", max_length=500)] = None,
) -> dict[str, str]:
    """Strava's subscription check: echoes `hub.challenge` when the verify token matches."""
    if not PROVIDER.is_configured():
        raise not_configured()
    if mode != "subscribe" or not challenge or not token_matches(verify_token):
        raise AppError("forbidden", 403, "The subscription check was refused.")
    return {"hub.challenge": challenge}


@router.post("/events", responses={401: {"description": "unauthorized"}})
async def events(
    request: Request,
    db: Db,
    enqueue: EnqueueDep,
    token: Annotated[str | None, Query(max_length=500)] = None,
) -> dict[str, Any]:
    if not PROVIDER.is_configured():
        raise not_configured()
    if not token_matches(token):
        raise AppError("unauthorized", 401, "The webhook secret is not valid.")
    queued = 0
    outcomes: list[str] = []
    for event in parse_events(await request.body()):
        if event.object_type == "activity" and event.aspect_type == "create":
            doc = await db[INTEGRATION_CONNECTIONS].find_one(
                {"provider": "strava", "external_user_id": event.owner_id}
            )
            if doc is not None and doc["status"] != "revoked":
                await enqueue("import_external_activity", str(doc["_id"]), event.object_id)
                queued += 1
            continue
        outcomes.append(await apply_event(db, event))
    log.info("strava_webhook", queued=queued, outcomes=outcomes)
    return {"queued": queued, "handled": len(outcomes)}
