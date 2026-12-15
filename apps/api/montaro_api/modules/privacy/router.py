"""Privacy zones of the logged-in user."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.privacy import service
from montaro_api.modules.privacy.schemas import (
    MemberOptInIn,
    MemberOptInOut,
    NewMemberList,
    NewMemberOut,
    PlanBadgeOptInIn,
    PlanBadgeOptInOut,
    TrailHeatOptInIn,
    TrailHeatOptInOut,
    ZoneCreate,
    ZoneList,
    ZoneOut,
)

router = APIRouter(tags=["privacy"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


def _out(zone: Document) -> ZoneOut:
    return ZoneOut(
        id=zone["_id"],
        label=zone["label"],
        center=list(zone["center"]["coordinates"]),
        radius_m=zone["radius_m"],
    )


@router.get("/me/privacy-zones", response_model=ZoneList)
async def list_(db: Db, user: User) -> ZoneList:
    return ZoneList(items=[_out(z) for z in await service.list_zones(db, user.id)])


@router.post("/me/privacy-zones", response_model=ZoneOut, status_code=201)
async def create(payload: ZoneCreate, db: Db, user: User) -> ZoneOut:
    return _out(await service.create_zone(db, user.id, payload))


@router.delete("/me/privacy-zones/{zone_id}", status_code=204)
async def delete(zone_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete_zone(db, user.id, zone_id)
    return Response(status_code=204)


@router.get("/me/trail-heat-opt-in", response_model=TrailHeatOptInOut)
async def get_trail_heat_opt_in(db: Db, user: User) -> TrailHeatOptInOut:
    return TrailHeatOptInOut(enabled=await service.is_trail_heat_enabled(db, user.id))


@router.put("/me/trail-heat-opt-in", response_model=TrailHeatOptInOut)
async def put_trail_heat_opt_in(
    payload: TrailHeatOptInIn, db: Db, user: User
) -> TrailHeatOptInOut:
    return TrailHeatOptInOut(
        enabled=await service.set_trail_heat_enabled(db, user.id, payload.enabled)
    )


@router.get("/me/plan-badge-opt-in", response_model=PlanBadgeOptInOut)
async def get_plan_badge_opt_in(db: Db, user: User) -> PlanBadgeOptInOut:
    return PlanBadgeOptInOut(enabled=await service.is_plan_badge_public(db, user.id))


@router.put("/me/plan-badge-opt-in", response_model=PlanBadgeOptInOut)
async def put_plan_badge_opt_in(
    payload: PlanBadgeOptInIn, db: Db, user: User
) -> PlanBadgeOptInOut:
    return PlanBadgeOptInOut(
        enabled=await service.set_plan_badge_public(db, user.id, payload.enabled)
    )


@router.get("/me/member-opt-in", response_model=MemberOptInOut)
async def get_member_opt_in(db: Db, user: User) -> MemberOptInOut:
    return MemberOptInOut(enabled=await service.is_member_public(db, user.id))


@router.put("/me/member-opt-in", response_model=MemberOptInOut)
async def put_member_opt_in(payload: MemberOptInIn, db: Db, user: User) -> MemberOptInOut:
    return MemberOptInOut(enabled=await service.set_member_public(db, user.id, payload.enabled))


@router.get("/public/new-members", response_model=NewMemberList)
async def list_new_members(db: Db) -> NewMemberList:
    """The newest members who chose to be listed. Public: no login, and only opted-in people."""
    return NewMemberList(
        items=[NewMemberOut(**item) for item in await service.new_public_members(db)]
    )
