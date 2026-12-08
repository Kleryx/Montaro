"""The user's own personal records; no endpoint here returns anyone else's data."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.personal_records import service
from montaro_api.modules.personal_records.schemas import ActivityRecords, MyRecords

router = APIRouter(tags=["personal_records"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get(
    "/activities/{activity_id:uuid}/records",
    response_model=ActivityRecords,
    responses={404: {"description": "not_found"}},
)
async def activity_records(activity_id: uuid.UUID, db: Db, user: User) -> ActivityRecords:
    return await service.activity_records(db, user.id, activity_id)


@router.get("/me/records", response_model=MyRecords)
async def my_records(db: Db, user: User) -> MyRecords:
    return await service.my_records(db, user.id)
