"""The logged-in user's own achievements. Nothing here is public or comparable between users."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.achievements import service
from montaro_api.modules.achievements.schemas import Achievements

router = APIRouter(tags=["achievements"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get("/me/achievements", response_model=Achievements)
async def my_achievements(db: Db, user: User) -> Achievements:
    return await service.my_achievements(db, user.id)
