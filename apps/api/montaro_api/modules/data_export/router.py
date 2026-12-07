"""Requesting and listing personal data exports."""

from typing import Annotated

from fastapi import APIRouter, Depends
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.data_export import service
from montaro_api.modules.data_export.queue import get_enqueue
from montaro_api.modules.data_export.schemas import ExportList, ExportQueued

router = APIRouter(prefix="/me", tags=["data_export"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.post("/export", status_code=202, response_model=ExportQueued)
async def request_export(
    db: Db,
    user: User,
    redis: Annotated[Redis, Depends(redis_client)],
    enqueue: Annotated[service.Enqueue, Depends(get_enqueue)],
) -> ExportQueued:
    return await service.request_export(db, redis, enqueue, user.id)


@router.get("/exports", response_model=ExportList)
async def list_exports(db: Db, user: User) -> ExportList:
    return await service.list_exports(db, user.id)
