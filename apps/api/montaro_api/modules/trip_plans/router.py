"""Trip plans of the logged-in user, and the public answers of the trusted contact."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.errors import AppError
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.trip_plans import service
from montaro_api.modules.trip_plans.schemas import (
    ExtendIn,
    StatusOut,
    TokenIn,
    TripPlanCreate,
    TripPlanCreated,
    TripPlanList,
    TripPlanOut,
)

router = APIRouter(tags=["trip-plans"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


def _out(trip: Document) -> TripPlanOut:
    return TripPlanOut(
        id=trip["_id"],
        plan_id=trip["plan_id"],
        trail_id=trip["trail_id"],
        start_at=trip["start_at"],
        expected_return_at=trip["expected_return_at"],
        contact=trip["contact"],
        notes=trip["notes"],
        status=trip["status"],
        created_at=trip["created_at"],
    )


@router.post("/trip-plans", response_model=TripPlanCreated, status_code=201)
async def create(payload: TripPlanCreate, db: Db, user: User) -> TripPlanCreated:
    account = await db[m.USERS].find_one({"_id": user.id})
    if account is None:
        raise AppError("unauthorized", 401, "Not signed in.")
    trip = await service.create_trip_plan(db, account, payload)
    return TripPlanCreated(id=trip["_id"])


@router.get("/trip-plans", response_model=TripPlanList)
async def mine(db: Db, user: User) -> TripPlanList:
    return TripPlanList(items=[_out(t) for t in await service.list_mine(db, user.id)])


@router.get("/trip-plans/{trip_id}/calendar.ics")
async def calendar(trip_id: uuid.UUID, db: Db, user: User) -> Response:
    body = await service.calendar_file(db, user.id, trip_id)
    return Response(
        body,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="montaro-tura.ics"'},
    )


@router.post("/trip-plans/{trip_id}/check-in", response_model=StatusOut)
async def check_in(trip_id: uuid.UUID, db: Db, user: User) -> StatusOut:
    trip = await service.check_in(db, user.id, trip_id)
    return StatusOut(status=trip["status"])


@router.post("/trip-plans/{trip_id}/extend", response_model=TripPlanOut)
async def extend(trip_id: uuid.UUID, payload: ExtendIn, db: Db, user: User) -> TripPlanOut:
    return _out(await service.extend(db, user.id, trip_id, payload))


@router.post("/trip-plans/{trip_id}/cancel", response_model=StatusOut)
async def cancel(trip_id: uuid.UUID, db: Db, user: User) -> StatusOut:
    trip = await service.cancel(db, user.id, trip_id)
    return StatusOut(status=trip["status"])


@router.post("/public/trip-plans/confirm", response_model=StatusOut)
async def confirm(payload: TokenIn, db: Db) -> StatusOut:
    return StatusOut(status=await service.confirm(db, payload.token))  # type: ignore[arg-type]


@router.post("/public/trip-plans/decline", response_model=StatusOut)
async def decline(payload: TokenIn, db: Db) -> StatusOut:
    return StatusOut(status=await service.decline(db, payload.token))  # type: ignore[arg-type]
