"""Personal pace of the logged-in user, for the planner's personal duration estimate."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.pace import service
from montaro_api.modules.pace.schemas import Pace

router = APIRouter(prefix="/me/pace", tags=["pace"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]
ActivityType = Literal[
    "hiking", "mtb", "bicycle", "running", "ski_touring", "snowshoe", "via_ferrata", "other"
]


@router.get("", response_model=Pace)
async def get_pace(
    db: Db, user: User, activity_type: Annotated[ActivityType, Query()] = "hiking"
) -> Pace:
    return await service.personal_pace(db, user.id, activity_type)
