"""GET /api/v1/trails/{slug}/exits."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from montaro_api.core import models as m
from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.trail_exits.queue import Enqueue, get_enqueue
from montaro_api.modules.trail_exits.schema import TRAIL_EXITS
from montaro_api.modules.trail_exits.schemas import Computing, TrailExits
from montaro_api.modules.trail_exits.service import geometry_hash, is_pending_stale
from montaro_api.modules.trail_profile.service import load_profile_data
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(prefix="/trails", tags=["trails"])


@router.get(
    "/{slug}/exits",
    response_model=TrailExits,
    responses={
        202: {"model": Computing, "description": "Being computed: retry after 10 seconds"},
        409: {"description": "profile_not_ready"},
        410: {"description": "trail_retired"},
        502: {"description": "provider_unavailable"},
        503: {"description": "provider_not_configured or routing_unavailable"},
    },
)
async def trail_exits(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    enqueue: Annotated[Enqueue, Depends(get_enqueue)],
) -> Any:
    """Computed, unverified ways off the trail; never a statement that an exit is safe."""
    trail = await get_active_trail_by_slug(db, slug)
    digest = geometry_hash(trail["geom"])
    doc = await db[TRAIL_EXITS].find_one({"_id": trail["_id"]})
    if doc is not None and doc["geometry_hash"] == digest:
        if doc.get("data") is not None:
            return TrailExits(computed_at=doc["computed_at"], items=doc["data"]["items"])
        error = doc.get("error")
        if error:
            raise AppError(error["code"], error["status"], "The exits could not be computed.")
        if not is_pending_stale(doc, m.now()):
            return _computing()
    await load_profile_data(db, trail)  # 409 profile_not_ready, nothing is queued
    await db[TRAIL_EXITS].replace_one(
        {"_id": trail["_id"]},
        {
            "_id": trail["_id"],
            "trail_id": trail["_id"],
            "geometry_hash": digest,
            "requested_at": m.now(),
            "computed_at": None,
            "data": None,
            "error": None,
        },
        upsert=True,
    )
    await enqueue("compute_trail_exits", str(trail["_id"]), f"trail_exits:{trail['_id']}:{digest}")
    return _computing()


def _computing() -> JSONResponse:
    return JSONResponse(Computing().model_dump(), status_code=202, headers={"Retry-After": "10"})
