"""POST /api/v1/routing/loop."""

from typing import Annotated

from fastapi import APIRouter, Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.ratelimit import rate_limit
from montaro_api.modules.routing_loop.schemas import LoopRequest, LoopResponse
from montaro_api.modules.routing_loop.service import generate_loop

router = APIRouter(prefix="/routing", tags=["routing"])


@router.post(
    "/loop",
    response_model=LoopResponse,
    dependencies=[Depends(rate_limit("routing-loop", 20, 60))],
    responses={
        422: {
            "description": "validation_error, waypoint_not_snappable (the start point) or "
            "no_loop_found (no loop within 25% of the requested length)"
        },
        429: {"description": "rate_limited (20 requests per minute)"},
        503: {"description": "provider_not_configured or routing_unavailable"},
    },
)
async def loop_endpoint(
    body: LoopRequest, db: Annotated[Database, Depends(get_db)]
) -> LoopResponse:
    """An automatically generated loop from the start point: a proposal to check, not a
    recommendation."""
    return await generate_loop(db, body.start, body.target_length_m, body.profile, body.seed)
