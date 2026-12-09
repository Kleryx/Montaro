"""GET /api/v1/trails/{slug}/transit: trains at the stations near the ends of a trail."""

from datetime import UTC, date, datetime
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.modules.trails.service import get_active_trail_by_slug
from montaro_api.modules.transit import service
from montaro_api.modules.transit.schemas import TrailTransit

router = APIRouter(tags=["transit"])
RO_TZ = ZoneInfo("Europe/Bucharest")


@router.get(
    "/trails/{slug}/transit",
    response_model=TrailTransit,
    response_model_by_alias=True,
    responses={404: {"description": "not_found"}, 422: {"description": "date_out_of_range"}},
)
async def trail_transit(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    date: date | None = None,  # noqa: A002
) -> TrailTransit:
    """Stations within 3 km (straight line) of the trail ends and the planned morning arrivals
    and afternoon departures of the trains that run on `date` (default: today, Romania time).
    Without imported timetables: `stations` empty and `data` null."""
    day = date or datetime.now(UTC).astimezone(RO_TZ).date()
    trail = await get_active_trail_by_slug(db, slug)
    return await service.trail_transit(db, trail, day)
