"""GET /api/v1/health and /api/v1/health/ready."""

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from montaro_api.core.config import get_settings
from montaro_api.core.db import get_session
from montaro_api.core.redis import redis_client

CHECK_TIMEOUT_S = 3.0

router = APIRouter(prefix="/health", tags=["health"])


class Health(BaseModel):
    status: str
    version: str


class Readiness(BaseModel):
    database: str
    redis: str


@router.get("", response_model=Health)
async def health() -> Health:
    return Health(status="ok", version=get_settings().montaro_git_sha or "dev")


@router.get("/ready", response_model=Readiness, responses={503: {"model": Readiness}})
async def ready(
    session: Annotated[AsyncSession, Depends(get_session)],
    redis: Annotated[Redis, Depends(redis_client)],
) -> JSONResponse:
    async def check_db() -> None:
        await session.execute(text("SELECT 1"))

    async def check_redis() -> None:
        await redis.ping()

    result = {}
    for name, check in (("database", check_db), ("redis", check_redis)):
        try:
            await asyncio.wait_for(check(), timeout=CHECK_TIMEOUT_S)
            result[name] = "ok"
        except Exception:  # noqa: BLE001 - any failure means the component is down
            result[name] = "error"
    status = 200 if all(v == "ok" for v in result.values()) else 503
    return JSONResponse(result, status_code=status)
