"""`/activities/stats`: the logged-in user's own totals and tracks. Nothing about other users."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.activity_stats import service
from montaro_api.modules.activity_stats.schemas import Period, Stats, TrackCollection

router = APIRouter(prefix="/activities/stats", tags=["activity_stats"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
ActivityType = Literal[
    "hiking", "mtb", "bicycle", "running", "ski_touring", "snowshoe", "via_ferrata", "other"
]


def _this_year() -> tuple[date, date]:
    today = date.today()
    return date(today.year, 1, 1), date(today.year, 12, 31)


@router.get("", response_model=Stats)
async def get_stats(
    db: Db,
    user: User,
    period: Annotated[Period, Query()] = "month",
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: Annotated[date | None, Query()] = None,
    type: Annotated[ActivityType | None, Query()] = None,  # noqa: A002
) -> Stats:
    default_from, default_to = _this_year()
    return await service.stats(db, user.id, period, from_ or default_from, to or default_to, type)


@router.get("/tracks", response_model=TrackCollection)
async def get_tracks(
    db: Db,
    user: User,
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: Annotated[date | None, Query()] = None,
    type: Annotated[ActivityType | None, Query()] = None,  # noqa: A002
) -> TrackCollection:
    default_from, default_to = _this_year()
    return await service.tracks(db, user.id, from_ or default_from, to or default_to, type)
