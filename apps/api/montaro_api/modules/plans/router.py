"""Saved plans: `/api/v1/plans`."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.core.ratelimit import rate_limit
from montaro_api.modules.plans import service, sharing
from montaro_api.modules.plans.schemas import (
    LinkIn,
    LinkOut,
    PeopleList,
    Plan,
    PlanCreate,
    PlanPage,
    PlanPatch,
    PublicPlan,
    ReceivedList,
    ShareIn,
    SharedWith,
)

router = APIRouter(tags=["plans"])
plans = APIRouter(prefix="/plans")

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
MaybeUser = Annotated[CurrentUser | None, Depends(get_current_user_optional)]

_ROUTING_ERRORS: dict[int | str, dict[str, Any]] = {
    422: {
        "description": "validation_error, plan_limit_reached or a routing error "
        "(too_many_waypoints, waypoint_not_snappable, no_route, route_too_long)"
    },
    503: {"description": "provider_not_configured or routing_unavailable"},
}


@plans.post("", response_model=Plan, status_code=201, responses=_ROUTING_ERRORS)
async def create(body: PlanCreate, db: Db, user: User) -> Plan:
    """Saves a plan; without a geometry the server routes the waypoints."""
    return await service.create(db, user.id, body)


@plans.get("", response_model=PlanPage)
async def list_(db: Db, user: User, page: Annotated[PageParams, Depends(page_params)]) -> PlanPage:
    return await service.list_plans(db, user.id, page)


@plans.get("/{plan_id}", response_model=Plan, responses={404: {"description": "not_found"}})
async def read(plan_id: uuid.UUID, db: Db, user: MaybeUser) -> Plan:
    """The owner reads any plan of theirs; anyone reads a plan shared by link."""
    return await service.get(db, plan_id, user.id if user else None)


@plans.patch("/{plan_id}", response_model=Plan, responses=_ROUTING_ERRORS)
async def patch(plan_id: uuid.UUID, body: PlanPatch, db: Db, user: User) -> Plan:
    return await service.update(db, user.id, plan_id, body)


@plans.delete("/{plan_id}", status_code=204)
async def delete(plan_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete(db, user.id, plan_id)
    return Response(status_code=204)


# --- sharing (#1243): declared before `plans` so that fixed paths win over `/{plan_id}` --------

_NOT_FOUND: dict[int | str, dict[str, Any]] = {404: {"description": "not_found"}}


@router.get(
    "/plans/people",
    response_model=PeopleList,
    dependencies=[Depends(rate_limit("plan-people", 30, 60))],
)
async def people(q: str, db: Db, user: User) -> PeopleList:
    """Accounts to share with, by e-mail (exact) or by the start of the name."""
    return PeopleList(items=await sharing.find_people(db, user.id, q))


@router.get("/plans/received", response_model=ReceivedList)
async def received(db: Db, user: User) -> ReceivedList:
    return ReceivedList(items=await sharing.received(db, user.id))


@router.delete("/plans/received/{plan_id}", status_code=204)
async def leave(plan_id: uuid.UUID, db: Db, user: User) -> Response:
    await sharing.leave(db, user.id, plan_id)
    return Response(status_code=204)


@router.get("/plans/{plan_id}/shares", response_model=SharedWith, responses=_NOT_FOUND)
async def shares(plan_id: uuid.UUID, db: Db, user: User) -> SharedWith:
    return await sharing.shared_with(db, user.id, plan_id)


@router.post(
    "/plans/{plan_id}/shares", response_model=SharedWith, status_code=201, responses=_NOT_FOUND
)
async def share(plan_id: uuid.UUID, body: ShareIn, db: Db, user: User) -> SharedWith:
    return await sharing.share_with(db, user.id, plan_id, body.recipient_id)


@router.delete("/plans/{plan_id}/shares/{recipient_id}", status_code=204, responses=_NOT_FOUND)
async def unshare(plan_id: uuid.UUID, recipient_id: uuid.UUID, db: Db, user: User) -> Response:
    await sharing.unshare(db, user.id, plan_id, recipient_id)
    return Response(status_code=204)


@router.post(
    "/plans/{plan_id}/link", response_model=LinkOut, status_code=201, responses=_NOT_FOUND
)
async def start_link(plan_id: uuid.UUID, body: LinkIn, db: Db, user: User) -> LinkOut:
    """Starts a secret link that expires; it can be stopped at any time. The URL is in this
    answer only."""
    return await sharing.start_link(db, user.id, plan_id, body.expires_in_days)


@router.delete("/plans/{plan_id}/link", status_code=204, responses=_NOT_FOUND)
async def stop_link(plan_id: uuid.UUID, db: Db, user: User) -> Response:
    await sharing.stop_link(db, user.id, plan_id)
    return Response(status_code=204)


@router.get(
    "/public/plans/{token}",
    response_model=PublicPlan,
    responses=_NOT_FOUND,
    dependencies=[Depends(rate_limit("plan-link", 60, 60))],
)
async def public(token: str, db: Db) -> PublicPlan:
    """The plan behind a link, without an account; stopped and expired links are a 404."""
    return await sharing.public_plan(db, token)


router.include_router(plans)
