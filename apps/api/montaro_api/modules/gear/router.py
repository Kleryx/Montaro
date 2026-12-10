"""Gear: `/api/v1/gear` (recommendations, packing lists and inventory)."""

import uuid
from datetime import UTC, date, datetime, time
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.ratelimit import rate_limit
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.gear import service
from montaro_api.modules.gear.schemas import (
    FromRecommendations,
    GearList,
    GearListCreate,
    GearListPage,
    GearListPatch,
    InventoryCreate,
    InventoryItem,
    InventoryPage,
    InventoryPatch,
    KidsAge,
    Pace,
    Recommendations,
)
from montaro_api.modules.gear.schemas import Group
from montaro_api.modules.trails.router import request_locale
from montaro_api.modules.weather.trail_service import today_ro

router = APIRouter(prefix="/gear", tags=["gear"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
MaybeUser = Annotated[CurrentUser | None, Depends(get_current_user_optional)]
RedisDep = Annotated[Redis, Depends(redis_client)]
Locale = Annotated[str, Depends(request_locale)]

_LIMIT: dict[int | str, dict[str, Any]] = {
    422: {"description": "validation_error or limit_reached"}
}


def current_time() -> datetime:
    return datetime.now(UTC)


Now = Annotated[datetime, Depends(current_time)]


def parse_departure(value: str | None) -> time:
    """`HH:MM` as a time; 08:00 when it is missing."""
    if value is None:
        return service.rules.DEPARTURE
    return time(int(value[:2]), int(value[3:]))


async def route_context(
    db: Database, user: CurrentUser | None, trail_slug: str | None, plan_id: uuid.UUID | None
) -> service.Context:
    """The trail (public) or the plan (its owner only) a request is about."""
    if (trail_slug is None) == (plan_id is None):
        raise AppError(
            "validation_error",
            422,
            "The request is not valid.",
            {
                "fields": [
                    {"field": "trail_slug", "issue": "send_exactly_one_of_trail_slug_plan_id"}
                ]
            },
        )
    if trail_slug is not None:
        return await service.trail_context(db, trail_slug)
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    assert plan_id is not None  # noqa: S101 - checked above
    return await service.plan_context(db, user.id, plan_id)


@router.get(
    "/recommendations",
    response_model=Recommendations,
    dependencies=[Depends(rate_limit("gear-recommendations", 30, 60))],
    responses={
        401: {"description": "plan_id without a session"},
        404: {"description": "not_found"},
    },
)
async def recommendations(  # noqa: PLR0913 - one argument per documented parameter
    db: Db,
    redis: RedisDep,
    user: MaybeUser,
    now: Now,
    trail_slug: str | None = None,
    plan_id: uuid.UUID | None = None,
    date: date | None = None,  # noqa: A002
    with_kids: bool = False,
    with_dog: bool = False,
    departure: Annotated[str | None, Query(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")] = None,
    pace: Pace = "normal",
    group: Group | None = None,
    kids_age: KidsAge | None = None,
) -> Recommendations:
    """Gear for a day on a trail or on one of your plans, each item with its reasons. The date
    defaults to today (Romania time) and `departure` (`HH:MM`, Romania time) to 08:00. `pace` is
    `personal` only for a logged-in user with enough activities; otherwise `normal` is used and
    `inputs.pace` says so. Without a usable forecast `forecast_available` is false."""
    context = await route_context(db, user, trail_slug, plan_id)
    options = service.Options(
        departure=parse_departure(departure),
        pace=pace,
        group=group,
        kids_age=kids_age,
        with_kids=with_kids,
        with_dog=with_dog,
        user_id=None if user is None else user.id,
    )
    return await service.recommend(db, redis, context, date or today_ro(now), options, now)


@router.get("/lists", response_model=GearListPage)
async def list_lists(db: Db, user: User) -> GearListPage:
    """All the packing lists of the user (at most 50), newest first."""
    return GearListPage(items=await service.list_lists(db, user.id))


@router.post("/lists", response_model=GearList, status_code=201, responses=_LIMIT)
async def create_list(body: GearListCreate, db: Db, user: User) -> GearList:
    return await service.create_list(db, user.id, body)


@router.post(
    "/lists/from-recommendations", response_model=GearList, status_code=201, responses=_LIMIT
)
async def create_list_from_recommendations(  # noqa: PLR0913 - the request and its dependencies
    body: FromRecommendations, db: Db, redis: RedisDep, user: User, now: Now, locale: Locale
) -> GearList:
    """A new list with the recommended items for a trail or one of your plans."""
    context = await route_context(db, user, body.trail_slug, body.plan_id)
    options = service.Options(
        departure=parse_departure(body.departure),
        pace=body.pace,
        group=body.group,
        kids_age=body.kids_age,
        with_kids=body.with_kids,
        with_dog=body.with_dog,
        user_id=user.id,
    )
    result = await service.recommend(db, redis, context, body.date, options, now)
    return await service.create_list_from_recommendations(
        db, user.id, context, result, body.name, locale
    )


@router.get(
    "/lists/{list_id}", response_model=GearList, responses={404: {"description": "not_found"}}
)
async def read_list(list_id: uuid.UUID, db: Db, user: User) -> GearList:
    return await service.get_list(db, user.id, list_id)


@router.patch("/lists/{list_id}", response_model=GearList, responses=_LIMIT)
async def patch_list(list_id: uuid.UUID, body: GearListPatch, db: Db, user: User) -> GearList:
    return await service.update_list(db, user.id, list_id, body)


@router.delete("/lists/{list_id}", status_code=204)
async def delete_list(list_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete_list(db, user.id, list_id)
    return Response(status_code=204)


@router.get("/inventory", response_model=InventoryPage)
async def list_inventory(db: Db, user: User) -> InventoryPage:
    """All the inventory items of the user (at most 500), oldest first."""
    return InventoryPage(items=await service.list_inventory(db, user.id))


@router.post("/inventory", response_model=InventoryItem, status_code=201, responses=_LIMIT)
async def create_inventory_item(body: InventoryCreate, db: Db, user: User) -> InventoryItem:
    return await service.create_inventory_item(db, user.id, body)


@router.patch("/inventory/{item_id}", response_model=InventoryItem)
async def patch_inventory_item(
    item_id: uuid.UUID, body: InventoryPatch, db: Db, user: User
) -> InventoryItem:
    return await service.update_inventory_item(db, user.id, item_id, body)


@router.delete("/inventory/{item_id}", status_code=204)
async def delete_inventory_item(item_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete_inventory_item(db, user.id, item_id)
    return Response(status_code=204)


__all__ = ["router"]
