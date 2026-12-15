"""GET /api/v1/pois/nearby and GET /api/v1/pois/{id}."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from montaro_api.core import models as m
from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.pois.peaks import SORTS, list_peaks
from montaro_api.modules.pois.schemas import NearbyPage, PeakListPage, PoiDetail, PoiTrailsPage
from montaro_api.modules.pois.service import (
    DEFAULT_TRAILS_RADIUS_M,
    MAX_RADIUS_M,
    MAX_TRAILS_RADIUS_M,
    get_active_poi,
    nearby_pois,
    poi_detail,
    trails_near_poi,
)
from montaro_api.modules.trails.router import request_locale

router = APIRouter(prefix="/pois", tags=["pois"])


def parse_categories(value: str | None) -> list[str]:
    if not value:
        return []
    categories = [part.strip() for part in value.split(",") if part.strip()]
    unknown = [c for c in categories if c not in m.POI_CATEGORIES]
    if unknown:
        raise AppError(
            "validation_error",
            422,
            "The request is not valid.",
            {"fields": [{"field": "categories", "issue": "invalid"}]},
        )
    return sorted(set(categories))


@router.get("/nearby", response_model=NearbyPage)
async def poi_nearby(
    db: Annotated[Database, Depends(get_db)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    lat: Annotated[float, Query(ge=-90, le=90)],
    radius_m: Annotated[int, Query(ge=1, le=MAX_RADIUS_M)] = 3000,
    categories: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> NearbyPage:
    """Active places around a point, nearest first, with distance and bearing from the point."""
    wanted = parse_categories(categories)
    return NearbyPage(items=await nearby_pois(db, lon, lat, radius_m, wanted, limit))


@router.get("/peaks", response_model=PeakListPage)
async def poi_peaks(
    db: Annotated[Database, Depends(get_db)],
    q: Annotated[str | None, Query(max_length=100)] = None,
    massif_id: str | None = None,
    min_ele_m: Annotated[int | None, Query(ge=0, le=9000)] = None,
    sort: Annotated[str, Query(description=f"One of: {', '.join(SORTS)}.")] = "ele",
    lon: Annotated[float | None, Query(ge=-180, le=180)] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> PeakListPage:
    """Named peaks, paginated: filter by name, massif and minimum altitude; sort by altitude,
    name or distance from (`lon`, `lat`). Peaks without altitude have `ele_m: null`."""
    return await list_peaks(
        db, q=q, massif_id=massif_id, min_ele_m=min_ele_m, sort=sort,
        lon=lon, lat=lat, offset=offset, limit=limit,
    )  # fmt: skip


@router.get("/{poi_id}", response_model=PoiDetail)
async def poi_get(
    poi_id: str,
    db: Annotated[Database, Depends(get_db)],
    locale: Annotated[str, Depends(request_locale)],
) -> PoiDetail:
    """Everything the place page needs; missing facts are `null`."""
    poi = await get_active_poi(db, poi_id)
    return await poi_detail(db, poi, locale)


@router.get("/{poi_id}/trails", response_model=PoiTrailsPage)
async def poi_trails(
    poi_id: str,
    db: Annotated[Database, Depends(get_db)],
    locale: Annotated[str, Depends(request_locale)],
    radius_m: Annotated[int, Query(ge=1, le=MAX_TRAILS_RADIUS_M)] = DEFAULT_TRAILS_RADIUS_M,
) -> PoiTrailsPage:
    """Active trails within `radius_m` (default 200) of the place, nearest first."""
    poi = await get_active_poi(db, poi_id)
    return PoiTrailsPage(radius_m=radius_m, items=await trails_near_poi(db, poi, radius_m, locale))
