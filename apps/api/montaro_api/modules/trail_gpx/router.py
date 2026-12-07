"""GET /api/v1/trails/{slug}/gpx."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_gpx.service import (
    attachment_name,
    build_trail_gpx,
    trail_waypoints,
)
from montaro_api.modules.trail_profile.schemas import Direction
from montaro_api.modules.trail_profile.service import (
    etag_matches,
    load_profile_data,
    variant_etag,
)
from montaro_api.modules.trails.router import request_locale
from montaro_api.modules.trails.service import get_active_trail_by_slug

GPX_MEDIA_TYPE = "application/gpx+xml"

router = APIRouter(prefix="/trails", tags=["trails"])


@router.get(
    "/{slug}/gpx",
    response_class=Response,
    responses={200: {"content": {GPX_MEDIA_TYPE: {}}}, 304: {"description": "Not modified"}},
)
async def trail_gpx(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    locale: Annotated[str, Depends(request_locale)],
    direction: Direction = "forward",
    if_none_match: Annotated[str | None, Header()] = None,
) -> Response:
    """A GPX 1.1 file: one track segment per continuous part, the POIs as waypoints, with the
    OpenStreetMap credit and the ODbL licence."""
    trail = await get_active_trail_by_slug(db, slug)
    etag = variant_etag(trail, f"gpx-{direction}-{locale}")
    headers = {"ETag": etag, "Vary": "Accept-Language"}
    if etag_matches(if_none_match, etag):
        return Response(status_code=304, headers=headers)
    try:
        data = await load_profile_data(db, trail)
    except AppError as exc:
        if exc.code != "profile_not_ready":
            raise
        data = None  # no elevations yet: the track is still valid, just without <ele>
    xml = build_trail_gpx(trail, direction, data, await trail_waypoints(db, trail), locale)
    return Response(
        xml,
        media_type=GPX_MEDIA_TYPE,
        headers={
            **headers,
            "Content-Disposition": f'attachment; filename="{attachment_name(trail["slug"])}"',
        },
    )
