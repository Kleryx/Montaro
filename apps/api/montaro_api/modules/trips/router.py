"""Multi-day trips: `/api/v1/trips`."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.trails.router import request_locale
from montaro_api.modules.trips import service
from montaro_api.modules.trips.gpx import attachment_name, build_trip_gpx
from montaro_api.modules.trips.schemas import Trip, TripCreate, TripPage, TripPatch

GPX_MEDIA_TYPE = "application/gpx+xml"

router = APIRouter(prefix="/trips", tags=["trips"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Locale = Annotated[str, Depends(request_locale)]

_ITEM_ERRORS: dict[int | str, dict[str, str]] = {
    422: {"description": "validation_error or trip_item_not_found"},
}


@router.post("", response_model=Trip, status_code=201, responses=_ITEM_ERRORS)
async def create(body: TripCreate, db: Db, user: User, locale: Locale) -> Trip:
    """Saves a trip made of days; each day is one of the user's plans or one trail."""
    return await service.create(db, user.id, body, locale)


@router.get("", response_model=TripPage)
async def list_(
    db: Db, user: User, locale: Locale, page: Annotated[PageParams, Depends(page_params)]
) -> TripPage:
    return await service.list_trips(db, user.id, page, locale)


@router.get("/{trip_id}", response_model=Trip, responses={404: {"description": "not_found"}})
async def read(trip_id: uuid.UUID, db: Db, user: User, locale: Locale) -> Trip:
    return await service.get(db, user.id, trip_id, locale)


@router.patch("/{trip_id}", response_model=Trip, responses=_ITEM_ERRORS)
async def patch(trip_id: uuid.UUID, body: TripPatch, db: Db, user: User, locale: Locale) -> Trip:
    return await service.update(db, user.id, trip_id, body, locale)


@router.delete("/{trip_id}", status_code=204)
async def delete(trip_id: uuid.UUID, db: Db, user: User) -> Response:
    await service.delete(db, user.id, trip_id)
    return Response(status_code=204)


@router.get(
    "/{trip_id}/gpx",
    response_class=Response,
    responses={200: {"content": {GPX_MEDIA_TYPE: {}}}, **_ITEM_ERRORS},
)
async def trip_gpx(trip_id: uuid.UUID, db: Db, user: User, locale: Locale) -> Response:
    """A GPX 1.1 file with one track per day and the overnight places as waypoints."""
    trip = await service.get_doc(db, user.id, trip_id)
    xml = await build_trip_gpx(db, user.id, trip, locale)
    return Response(
        xml,
        media_type=GPX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{attachment_name(trip)}"'},
    )
