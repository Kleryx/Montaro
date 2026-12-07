"""Live shares of the logged-in user, and the public read by token."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.redis import redis_client
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.live_share import service
from montaro_api.modules.live_share.schemas import (
    PositionsIn,
    PublicShare,
    ShareCreate,
    ShareCreated,
    ShareList,
    ShareOut,
)

router = APIRouter(tags=["live-share"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


def _out(share: Document) -> ShareOut:
    return ShareOut(
        id=share["_id"],
        label=share["label"],
        plan_id=share["plan_id"],
        created_at=share["created_at"],
        expires_at=share["expires_at"],
        ended_at=share["ended_at"],
        status=service.effective_status(share, m.now()),  # type: ignore[arg-type]
    )


@router.post("/live-shares", response_model=ShareCreated, status_code=201)
async def create(payload: ShareCreate, db: Db, user: User) -> ShareCreated:
    share, token = await service.create_share(db, user.id, payload)
    return ShareCreated(
        id=share["_id"],
        token=token,
        share_url=service.share_url(token),
        expires_at=share["expires_at"],
    )


@router.get("/live-shares", response_model=ShareList)
async def mine(db: Db, user: User) -> ShareList:
    return ShareList(items=[_out(s) for s in await service.list_active(db, user.id)])


@router.post("/live-shares/{share_id}/positions", status_code=204)
async def positions(
    share_id: uuid.UUID,
    payload: PositionsIn,
    db: Db,
    user: User,
    redis: Annotated[Redis, Depends(redis_client)],
) -> Response:
    await service.add_positions(db, redis, user.id, share_id, payload.positions)
    return Response(status_code=204)


@router.post("/live-shares/{share_id}/stop", response_model=ShareOut)
async def stop(share_id: uuid.UUID, db: Db, user: User) -> ShareOut:
    return _out(await service.stop_share(db, user.id, share_id))


@router.get("/public/live-shares/{token}", response_model=PublicShare)
async def public(token: str, db: Db) -> PublicShare:
    return PublicShare(**await service.public_view(db, token))
