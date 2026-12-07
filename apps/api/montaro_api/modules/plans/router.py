"""Saved plans: `/api/v1/plans`."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.plans import service
from montaro_api.modules.plans.schemas import Plan, PlanCreate, PlanPage, PlanPatch

router = APIRouter(prefix="/plans", tags=["plans"])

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


@router.post("", response_model=Plan, status_code=201, responses=_ROUTING_ERRORS)
async def create(body: PlanCreate, db: Db, user: User) -> Plan:
    """Saves a plan; without a geometry the server routes the waypoints."""
    return await service.create(db, user.id, body)


@router.get("", response_model=PlanPage)
async def list_(db: Db, user: User, page: Annotated[PageParams, Depends(page_params)]) -> PlanPage:
    return await service.list_plans(db, user.id, page)


@router.get("/{plan_id}", response_model=Plan, responses={404: {"description": "not_found"}})
async def read(plan_id: uuid.UUID, db: Db, user: MaybeUser) -> Plan:
    """The owner reads any plan of theirs; anyone reads a plan shared by link."""
    return await service.get(db, plan_id, user.id if user else None)


@router.patch("/{plan_id}", response_model=Plan, responses=_ROUTING_ERRORS)
async def patch(plan_id: uuid.UUID, body: PlanPatch, db: Db, user: User) -> Plan:
    return await service.update(db, user.id, plan_id, body)


@router.delete("/{plan_id}", status_code=204)
async def delete(plan_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete(db, user.id, plan_id)
    return Response(status_code=204)
