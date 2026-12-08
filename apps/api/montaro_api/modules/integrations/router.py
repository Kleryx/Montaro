"""Integrations with activity providers: `/api/v1/integrations`."""

import re
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from redis.asyncio import Redis

from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.integrations import service
from montaro_api.modules.integrations.queue import Enqueue, get_enqueue
from montaro_api.modules.integrations.registry import get_provider
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS
from montaro_api.modules.integrations.schemas import IntegrationList, Queued, WebhookAck

router = APIRouter(prefix="/integrations", tags=["integrations"])
log = get_logger("montaro.integrations")

Db = Annotated[Database, Depends(get_db)]
RedisDep = Annotated[Redis, Depends(redis_client)]
User = Annotated[CurrentUser, Depends(get_current_user)]
OptionalUser = Annotated[CurrentUser | None, Depends(get_current_user_optional)]
EnqueueDep = Annotated[Enqueue, Depends(get_enqueue)]

_ERROR_CODE = re.compile(r"^[a-z_]{1,40}$")


@router.get("", response_model=IntegrationList)
async def list_integrations(db: Db, user: User) -> IntegrationList:
    """The six supported providers; `enabled` is false when the server has no settings for one."""
    return IntegrationList(items=await service.list_integrations(db, user.id))


@router.get(
    "/{provider}/connect",
    status_code=302,
    responses={503: {"description": "provider_not_configured"}},
)
async def connect(
    provider: str,
    request: Request,
    redis: RedisDep,
    user: User,
    next: Annotated[str | None, Query(max_length=2000)] = None,
) -> RedirectResponse:
    """Sends the browser to the provider (state in Redis for 10 minutes, PKCE where supported)."""
    found = get_provider(provider)
    url = await service.start(redis, found, user.id, str(request.base_url), next)
    return RedirectResponse(url, status_code=302)


@router.get("/{provider}/callback", status_code=302)
async def callback(
    provider: str,
    db: Db,
    redis: RedisDep,
    user: OptionalUser,
    enqueue: EnqueueDep,
    code: Annotated[str | None, Query(max_length=2000)] = None,
    state: Annotated[str | None, Query(max_length=200)] = None,
    error: Annotated[str | None, Query(max_length=100)] = None,
) -> RedirectResponse:
    """Keeps the encrypted tokens and returns to the site with `?connected=` or `?error=`."""
    web_url = get_settings().web_url
    try:
        found = get_provider(provider)
        record = await service.take_state(redis, state)
    except AppError as exc:
        return RedirectResponse(
            service.result_url(web_url, service.DEFAULT_NEXT, error=exc.code), status_code=302
        )
    next_path = service.safe_next(record.get("next"))
    try:
        if user is None or str(user.id) != record.get("user_id"):
            raise service.state_invalid()
        if error:
            raise AppError("oauth_denied", 400, "The provider did not authorize the connection.")
        await service.finish_connect(db, redis, found, record, code)
    except AppError as exc:
        code_out = exc.code if _ERROR_CODE.match(exc.code) else "internal_error"
        return RedirectResponse(
            service.result_url(web_url, next_path, error=code_out), status_code=302
        )
    doc = await db[INTEGRATION_CONNECTIONS].find_one({"user_id": user.id, "provider": provider})
    if doc is not None:
        try:
            await enqueue("sync_connection", str(doc["_id"]))
        except Exception:  # the first import is a convenience; the user can sync by hand
            log.warning("integration_first_sync_not_queued", provider=provider)
    return RedirectResponse(
        service.result_url(web_url, next_path, connected=provider), status_code=302
    )


@router.delete("/{provider}", status_code=204, responses={404: {"description": "not_found"}})
async def disconnect(provider: str, db: Db, user: User) -> Response:
    """Revokes at the provider and drops the tokens; imported activities stay."""
    await service.disconnect(db, user.id, provider)
    return Response(status_code=204)


@router.post(
    "/{provider}/sync",
    status_code=202,
    response_model=Queued,
    responses={404: {"description": "not_found"}, 429: {"description": "rate_limited"}},
)
async def sync(
    provider: str, db: Db, redis: RedisDep, user: User, enqueue: EnqueueDep
) -> Queued:
    """Queues an import of the new activities; at most once every 10 minutes."""
    get_provider(provider)
    doc = await db[INTEGRATION_CONNECTIONS].find_one({"user_id": user.id, "provider": provider})
    if doc is None:
        raise AppError("not_found", 404, "This integration is not connected.")
    await service.claim_sync(redis, user.id, provider)
    try:
        await enqueue("sync_connection", str(doc["_id"]))
    except Exception as exc:
        await redis.delete(f"{service.SYNC_PREFIX}{user.id}:{provider}")
        raise AppError("provider_unavailable", 503, "The job queue is unavailable.") from exc
    return Queued()


@router.post(
    "/{provider}/webhook",
    response_model=WebhookAck,
    responses={401: {"description": "unauthorized: bad signature"}},
)
async def webhook(provider: str, request: Request, db: Db, enqueue: EnqueueDep) -> WebhookAck:
    """Called by the provider. The signature is checked first; an invalid one queues nothing."""
    found = get_provider(provider)
    if not await found.verify_webhook(request):
        raise AppError("unauthorized", 401, "The webhook signature is not valid.")
    queued = 0
    for event in found.parse_webhook(await request.body()):
        doc = await db[INTEGRATION_CONNECTIONS].find_one(
            {"provider": provider, "external_user_id": event.external_user_id}
        )
        if doc is None:
            continue  # an account that is not connected (any more)
        await enqueue("import_external_activity", str(doc["_id"]), event.external_id)
        queued += 1
    return WebhookAck(queued=queued)

