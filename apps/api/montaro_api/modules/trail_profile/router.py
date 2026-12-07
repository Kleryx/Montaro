"""GET /api/v1/trails/{slug}/profile."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response

from montaro_api.core.db import Database, get_db
from montaro_api.modules.trail_profile.schemas import Direction, TrailProfile
from montaro_api.modules.trail_profile.service import (
    build_profile,
    etag_matches,
    load_profile_data,
    variant_etag,
)
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(prefix="/trails", tags=["trails"])


@router.get(
    "/{slug}/profile",
    response_model=TrailProfile,
    responses={304: {"description": "Not modified"}},
)
async def trail_profile(
    slug: str,
    response: Response,
    db: Annotated[Database, Depends(get_db)],
    direction: Direction = "forward",
    if_none_match: Annotated[str | None, Header()] = None,
) -> TrailProfile | Response:
    """Distances, elevations, continuous parts, ascent/descent and the steepest sections."""
    trail = await get_active_trail_by_slug(db, slug)
    etag = variant_etag(trail, f"profile-{direction}")
    headers = {"ETag": etag}
    if etag_matches(if_none_match, etag):
        return Response(status_code=304, headers=headers)
    data = await load_profile_data(db, trail)
    response.headers.update(headers)
    return build_profile(data, trail, direction)
