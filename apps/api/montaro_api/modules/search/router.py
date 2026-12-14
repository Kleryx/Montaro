"""GET /api/v1/search: trails, places and areas, with or without diacritics."""

import math
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from montaro_api.core.db import Database, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.search.question import answer_question
from montaro_api.modules.search.schema import DOC_TYPES
from montaro_api.modules.search.service import search
from montaro_api.modules.trails.schemas import TrailSummary

MIN_QUERY = 2
MAX_QUERY = 100
DEFAULT_LIMIT = 10
MAX_LIMIT = 25

router = APIRouter(prefix="/search", tags=["search"])


class SearchMarking(BaseModel):
    shape: str
    color: str


class SearchItem(BaseModel):
    type: str
    id: str
    slug: str | None
    name: str
    subtitle: str | None
    category: str | None
    marking: SearchMarking | None
    length_m: int | None
    center: list[float]
    score: float


class SearchResults(BaseModel):
    items: list[SearchItem]


def _invalid(field: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": "invalid"}]},
    )


def _types(value: str | None) -> tuple[str, ...]:
    if not value:
        return DOC_TYPES
    types = tuple(dict.fromkeys(part.strip() for part in value.split(",") if part.strip()))
    if not types or any(t not in DOC_TYPES for t in types):
        raise _invalid("types")
    return types


def _near(value: str | None) -> tuple[float, float] | None:
    if not value:
        return None
    try:
        lon, lat = (float(part) for part in value.split(","))
    except ValueError as exc:
        raise _invalid("near") from exc
    if not (math.isfinite(lon) and math.isfinite(lat) and -180 <= lon <= 180 and -90 <= lat <= 90):
        raise _invalid("near")
    return lon, lat


@router.get("", response_model=SearchResults)
async def search_endpoint(
    db: Annotated[Database, Depends(get_db)],
    q: Annotated[str, Query()],
    types: Annotated[str | None, Query(description="trail,poi,area")] = None,
    near: Annotated[str | None, Query(description="lon,lat")] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = DEFAULT_LIMIT,
) -> SearchResults:
    text = q.strip()
    if len(text) < MIN_QUERY:
        raise AppError("query_too_short", 422, "The search text is too short.", {"min": MIN_QUERY})
    if len(text) > MAX_QUERY:
        raise AppError("query_too_long", 422, "The search text is too long.", {"max": MAX_QUERY})
    hits = await search(db, text, _types(types), _near(near), limit)
    items: list[dict[str, Any]] = []
    for hit in hits:
        row = hit.row
        items.append(
            {
                "type": row["doc_type"],
                "id": str(row["ref_id"]),
                "slug": row.get("slug"),
                "name": row["name"],
                "subtitle": row.get("subtitle"),
                "category": row.get("category"),
                "marking": row.get("marking"),
                "length_m": row.get("length_m"),
                "center": row["center"],
                "score": round(hit.score, 4),
            }
        )
    return SearchResults.model_validate({"items": items})


QUESTION_MAX = 300


class QuestionChip(BaseModel):
    field: str
    value: Any


class QuestionResults(BaseModel):
    """`understood` is false when the text names no known area and no condition: then the web
    shows the plain name search. `nearby` is filled only when no trail meets every condition."""

    understood: bool
    filters: dict[str, Any]
    chips: list[QuestionChip]
    unsupported: list[str]
    items: list[TrailSummary]
    nearby: list[TrailSummary]
    nearby_kind: Literal["same_area", "any_area"] | None


@router.get("/question", response_model=QuestionResults)
async def question_endpoint(
    db: Annotated[Database, Depends(get_db)],
    q: Annotated[str, Query()],
    locale: Annotated[Literal["ro", "en"], Query()] = "ro",
) -> QuestionResults:
    """Exact results for a question in words (#1023): the area and the conditions written in it
    are filters, without AI."""
    text = " ".join(q.split())
    if len(text) < MIN_QUERY:
        raise AppError("query_too_short", 422, "The search text is too short.", {"min": MIN_QUERY})
    if len(text) > QUESTION_MAX:
        raise AppError("query_too_long", 422, "The search text is too long.", {"max": QUESTION_MAX})
    answer = await answer_question(db, text, locale)
    return QuestionResults(
        understood=answer.understood,
        filters=answer.filters,
        chips=[QuestionChip(field=c.field, value=c.value) for c in answer.chips],
        unsupported=answer.unsupported,
        items=answer.items,
        nearby=answer.nearby,
        nearby_kind=answer.nearby_kind,
    )
