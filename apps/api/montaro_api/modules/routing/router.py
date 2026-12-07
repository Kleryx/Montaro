"""POST /api/v1/routing/route."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.ratelimit import rate_limit
from montaro_api.modules.routing.schemas import RouteRequest, RouteResponse
from montaro_api.modules.routing.service import route

router = APIRouter(prefix="/routing", tags=["routing"])


@router.post(
    "/route",
    response_model=RouteResponse,
    dependencies=[Depends(rate_limit("routing-route", 60, 60))],
    responses={
        422: {
            "description": "validation_error, too_many_waypoints, waypoint_not_snappable, "
            "no_route, route_too_long"
        },
        429: {"description": "rate_limited (60 requests per minute)"},
        503: {"description": "provider_not_configured or routing_unavailable"},
    },
)
async def route_endpoint(
    body: RouteRequest, db: Annotated[Database, Depends(get_db)]
) -> RouteResponse:
    """A route on real trails through 2-50 waypoints, with statistics and the trails used."""
    return await route(
        db,
        body.waypoints,
        body.profile,
        prefer_marked=body.options.prefer_marked,
        avoid_roads=body.options.avoid_roads,
    )
