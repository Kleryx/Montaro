"""GET /api/v1/trails/{slug}/similar."""

from typing import Annotated

from fastapi import APIRouter, Depends
from redis.asyncio import Redis

from montaro_api.core.db import Database, get_db
from montaro_api.core.redis import redis_client
from montaro_api.modules.similar_trails.schemas import SimilarTrails
from montaro_api.modules.similar_trails.service import similar_trails
from montaro_api.modules.trails.router import request_locale
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(prefix="/trails", tags=["trails"])


@router.get(
    "/{slug}/similar",
    response_model=SimilarTrails,
    responses={404: {"description": "not_found"}, 410: {"description": "trail_retired"}},
)
async def trail_similar(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    redis: Annotated[Redis, Depends(redis_client)],
    locale: Annotated[str, Depends(request_locale)],
) -> SimilarTrails:
    """Up to 6 nearby active trails of the same activity; ranked only by distance and length."""
    trail = await get_active_trail_by_slug(db, slug)
    return await similar_trails(db, redis, trail, locale)
