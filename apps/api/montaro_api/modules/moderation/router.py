"""User flags and the moderators' queue."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, require_roles
from montaro_api.modules.moderation import service
from montaro_api.modules.moderation.schemas import (
    DecisionIn,
    FlagIn,
    FlagOut,
    Item,
    ItemPage,
    Target,
    TargetType,
    WarningPage,
)

router = APIRouter(tags=["moderation"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Moderator = Annotated[CurrentUser, Depends(require_roles("moderator", "admin"))]
Handlers = Annotated[service.Handlers, Depends(service.get_handlers)]


@router.post("/flags", response_model=FlagOut, status_code=201)
async def create_flag(payload: FlagIn, db: Db, user: User, handlers: Handlers) -> FlagOut:
    flag = await service.create_flag(db, handlers, user.id, payload)
    return FlagOut(
        id=flag["_id"],
        target=Target(type=flag["target_type"], id=flag["target_id"]),
        reason=flag["reason"],
        created_at=flag["created_at"],
    )


@router.get("/moderation/warnings", response_model=WarningPage)
async def my_warnings(
    db: Db, user: User, page: Annotated[PageParams, Depends(page_params)]
) -> WarningPage:
    """The warnings the signed-in person received from the moderators."""
    return await service.list_warnings(db, user.id, page)


@router.get("/admin/moderation/queue", response_model=ItemPage)
async def queue(
    db: Db,
    _: Moderator,
    handlers: Handlers,
    page: Annotated[PageParams, Depends(page_params)],
    status: Annotated[Literal["open", "resolved"], Query()] = "open",
    type: Annotated[TargetType | None, Query()] = None,  # noqa: A002
) -> ItemPage:
    return await service.list_queue(db, handlers, page, status, type)


@router.post("/admin/moderation/items/{item_id}/decision", response_model=Item)
async def decide(
    item_id: uuid.UUID,
    payload: DecisionIn,
    request: Request,
    db: Db,
    moderator: Moderator,
    handlers: Handlers,
) -> Item:
    ip = request.client.host if request.client else None
    return await service.decide(db, handlers, moderator.id, item_id, payload, ip)
