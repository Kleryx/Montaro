"""GET /api/v1/trails (the public trail list with filters) and GET /api/v1/trails/{slug}."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import Field

from montaro_api.core import models as m
from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.modules.saved_trails.schema import SAVED_TRAILS
from montaro_api.modules.photos.covers import cover_for
from montaro_api.modules.trails.schemas import (
    Activity,
    DogFilter,
    MarkingColor,
    MarkingShape,
    MassifCount,
    MassifDetail,
    MassifList,
    SacScale,
    Sort,
    TrailDetail,
    TrailPage,
)
from montaro_api.modules.trails.massif import massif_by_slug, massif_detail, massif_slug
from montaro_api.modules.trails.service import (
    TrailFilters,
    etag_matches,
    get_active_trail_by_slug,
    list_trails,
    massif_counts,
    parse_bbox,
    parse_near,
    summaries,
    trail_detail,
    trail_etag,
)

router = APIRouter(prefix="/trails", tags=["trails"])


def request_locale(accept_language: Annotated[str | None, Header()] = None) -> str:
    """`en` when the client prefers English, otherwise Romanian (the default)."""
    first = (accept_language or "").split(",")[0].strip().lower()
    return "en" if first.startswith("en") else "ro"


@router.get("", response_model=TrailPage)
async def trail_list(  # noqa: PLR0913 - one argument per documented filter
    db: Annotated[Database, Depends(get_db)],
    page: Annotated[PageParams, Depends(page_params)],
    locale: Annotated[str, Depends(request_locale)],
    bbox: Annotated[str | None, Query(description="minLon,minLat,maxLon,maxLat")] = None,
    q: Annotated[str | None, Query(min_length=2, max_length=100)] = None,
    activity: Activity = "hiking",
    length_min: Annotated[int | None, Query(ge=0)] = None,
    length_max: Annotated[int | None, Query(ge=0)] = None,
    ascent_min: Annotated[int | None, Query(ge=0)] = None,
    ascent_max: Annotated[int | None, Query(ge=0)] = None,
    duration_min: Annotated[int | None, Query(ge=0)] = None,
    duration_max: Annotated[int | None, Query(ge=0)] = None,
    effort: Annotated[list[Annotated[int, Field(ge=1, le=4)]] | None, Query()] = None,
    sac_max: SacScale | None = None,
    include_unknown: bool = True,
    marking_shape: Annotated[list[MarkingShape] | None, Query()] = None,
    marking_color: Annotated[list[MarkingColor] | None, Query()] = None,
    area_id: uuid.UUID | None = None,
    loop: bool | None = None,
    has_hut: bool = False,
    has_water: bool = False,
    family: bool = False,
    dog: DogFilter | None = None,
    wheelchair: bool = False,
    sort: Sort = "relevance",
    near: Annotated[str | None, Query(description="lon,lat")] = None,
) -> TrailPage:
    """Active trails only. Unknown values are `null`; `total_estimate` stops at 10,000."""
    filters = TrailFilters(
        bbox=parse_bbox(bbox) if bbox else None,
        q=q,
        activity=activity,
        length_min=length_min,
        length_max=length_max,
        ascent_min=ascent_min,
        ascent_max=ascent_max,
        duration_min=duration_min,
        duration_max=duration_max,
        effort=effort or [],
        sac_max=sac_max,
        include_unknown=include_unknown,
        marking_shape=list(marking_shape or []),
        marking_color=list(marking_color or []),
        area_id=area_id,
        loop=loop,
        has_hut=has_hut,
        has_water=has_water,
        family=family,
        dog=dog,
        wheelchair=wheelchair,
        sort=sort,
        near=parse_near(near) if near else None,
    )
    result = await list_trails(db, filters, page.limit, page.cursor)
    return TrailPage(
        items=await summaries(db, result.trails, locale),
        next_cursor=result.next_cursor,
        total_estimate=result.total_estimate,
    )


@router.get("/popular", response_model=TrailPage)
async def popular_trails(
    db: Annotated[Database, Depends(get_db)],
    locale: Annotated[str, Depends(request_locale)],
    limit: Annotated[int, Query(ge=1, le=20)] = 8,
) -> TrailPage:
    """Active trails saved by the most people (#1177). Only real saves count; trails nobody saved
    are not listed, so the list can be empty. Nothing is ranked by a made-up score."""
    counts = await (
        await db[SAVED_TRAILS].aggregate(
            [
                {"$group": {"_id": "$trail_id", "n": {"$sum": 1}}},
                {"$sort": {"n": -1, "_id": 1}},
                {"$limit": limit * 3},
            ]
        )
    ).to_list(limit * 3)
    order = {row["_id"]: i for i, row in enumerate(counts)}
    docs = await (
        db[m.TRAILS]
        .find({"_id": {"$in": list(order)}, "status": "active", "activity": "hiking"}, {"geom": 0, "tags": 0})
        .to_list(None)
    )
    docs.sort(key=lambda d: order[d["_id"]])
    docs = docs[:limit]
    return TrailPage(
        items=await summaries(db, docs, locale), next_cursor=None, total_estimate=len(docs)
    )


@router.get("/areas", response_model=MassifList)
async def massif_list(
    db: Annotated[Database, Depends(get_db)], activity: Activity = "hiking"
) -> MassifList:
    """The editorial massifs (`areas.kind = massif`) with their trail counts; empty if none exist."""
    rows = await massif_counts(db, activity)
    return MassifList(
        items=[
            MassifCount(
                id=str(a["_id"]),
                name=a["name"],
                trail_count=n,
                slug=massif_slug(a["name"]) or None,
            )
            for a, n in rows
        ]
    )


@router.get("/areas/{slug}", response_model=MassifDetail)
async def massif_get(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    activity: Activity = "hiking",
) -> MassifDetail:
    """The massif with this slug (`fagaras`), its trail count, highest point and huts; or 404."""
    return await massif_detail(db, await massif_by_slug(db, slug), activity)


@router.get("/{slug}", response_model=TrailDetail, responses={304: {"description": "Not modified"}})
async def trail_get(
    slug: str,
    response: Response,
    db: Annotated[Database, Depends(get_db)],
    locale: Annotated[str, Depends(request_locale)],
    if_none_match: Annotated[str | None, Header()] = None,
) -> TrailDetail | Response:
    """Everything the trail page needs. Public: the same with or without a session."""
    trail = await get_active_trail_by_slug(db, slug)
    etag = trail_etag(trail, locale, await cover_for(db, trail["_id"]))
    headers = {"ETag": etag, "Vary": "Accept-Language"}
    if etag_matches(if_none_match, etag):
        return Response(status_code=304, headers=headers)
    response.headers.update(headers)
    return await trail_detail(db, trail, locale)
