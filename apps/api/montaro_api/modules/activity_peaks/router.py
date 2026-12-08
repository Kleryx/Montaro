"""The logged-in user's own peaks: all of them, and those of one of their activities."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.activity_peaks import service
from montaro_api.modules.activity_peaks.schemas import ActivityPeaks, ReachedPeaks

router = APIRouter(tags=["activity_peaks"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get("/me/peaks", response_model=ReachedPeaks)
async def my_peaks(
    db: Db, user: User, year: Annotated[int | None, Query(ge=1900, le=2100)] = None
) -> ReachedPeaks:
    return await service.my_peaks(db, user.id, year)


@router.get(
    "/activities/{activity_id:uuid}/peaks",
    response_model=ActivityPeaks,
    responses={404: {"description": "not_found"}},
)
async def activity_peaks(activity_id: uuid.UUID, db: Db, user: User) -> ActivityPeaks:
    return await service.activity_peaks(db, user.id, activity_id)
