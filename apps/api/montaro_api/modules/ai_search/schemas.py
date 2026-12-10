"""Request and response models, and the validation of the filters the model proposes.

`AiFilters` is lenient on purpose: an unknown key is dropped, a value of the wrong type or
outside the allowed set is dropped, and a number outside its range is clamped. Only parameters of
`GET /api/v1/trails` survive, plus `area_name` (resolved to `area_id` by the service).
"""

import math
from typing import Any, Literal, get_args

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationInfo,
    field_validator,
    model_validator,
)

from montaro_api.modules.trails.schemas import (
    Activity,
    MarkingColor,
    MarkingShape,
    SacScale,
    Sort,
    TrailSummary,
)

MIN_QUERY = 3
MAX_QUERY = 300

LENGTH_LIMIT_M = 300_000
ASCENT_LIMIT_M = 10_000
DURATION_LIMIT_S = 7 * 24 * 3600
AREA_NAME_MAX = 100
UNSUPPORTED_MAX = 10
UNSUPPORTED_ITEM_MAX = 120

ACTIVITIES: tuple[str, ...] = get_args(Activity)
SAC_SCALES: tuple[str, ...] = get_args(SacScale)
MARKING_SHAPES = tuple(s for s in get_args(MarkingShape) if s != "unknown")
MARKING_COLORS = tuple(c for c in get_args(MarkingColor) if c != "unknown")
# Sorting by distance needs a point the model cannot know.
SORTS = tuple(s for s in get_args(Sort) if s != "distance")

RANGES = {
    "length_min": LENGTH_LIMIT_M,
    "length_max": LENGTH_LIMIT_M,
    "ascent_min": ASCENT_LIMIT_M,
    "ascent_max": ASCENT_LIMIT_M,
    "duration_max": DURATION_LIMIT_S,
}


def _number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        number = float(value)
    elif isinstance(value, str):
        try:
            number = float(value.strip())
        except ValueError:
            return None
    else:
        return None
    return number if math.isfinite(number) else None


def _choices(value: Any, allowed: tuple[str, ...]) -> list[str] | None:
    items = value if isinstance(value, list) else [value]
    kept = [v for v in allowed if v in {i for i in items if isinstance(i, str)}]
    return kept or None


class AiFilters(BaseModel):
    """Validated filters. `None` means "not asked for"."""

    model_config = ConfigDict(extra="ignore")

    activity: str = "hiking"
    length_min: int | None = None
    length_max: int | None = None
    ascent_min: int | None = None
    ascent_max: int | None = None
    duration_max: int | None = None
    effort: list[int] | None = None
    sac_max: str | None = None
    marking_shape: list[str] | None = None
    marking_color: list[str] | None = None
    loop: bool | None = None
    has_hut: bool | None = None
    has_water: bool | None = None
    sort: str | None = None
    area_name: str | None = None

    @field_validator("activity", mode="before")
    @classmethod
    def _activity(cls, value: Any) -> str:
        return value if value in ACTIVITIES else "hiking"

    @field_validator(*RANGES, mode="before")
    @classmethod
    def _clamp(cls, value: Any, info: ValidationInfo) -> int | None:
        number = _number(value)
        if number is None:
            return None
        return int(min(max(round(number), 0), RANGES[str(info.field_name)]))

    @field_validator("effort", mode="before")
    @classmethod
    def _effort(cls, value: Any) -> list[int] | None:
        items = value if isinstance(value, list) else [value]
        levels = set()
        for item in items:
            number = _number(item)
            if number is not None and number.is_integer() and 1 <= number <= 4:
                levels.add(int(number))
        return sorted(levels) or None

    @field_validator("sac_max", mode="before")
    @classmethod
    def _sac(cls, value: Any) -> str | None:
        if isinstance(value, str) and value.strip().upper() in SAC_SCALES:
            return value.strip().upper()
        return None

    @field_validator("marking_shape", mode="before")
    @classmethod
    def _shapes(cls, value: Any) -> list[str] | None:
        return _choices(value, MARKING_SHAPES)

    @field_validator("marking_color", mode="before")
    @classmethod
    def _colors(cls, value: Any) -> list[str] | None:
        return _choices(value, MARKING_COLORS)

    @field_validator("loop", mode="before")
    @classmethod
    def _loop(cls, value: Any) -> bool | None:
        return value if isinstance(value, bool) else None

    @field_validator("has_hut", "has_water", mode="before")
    @classmethod
    def _wanted(cls, value: Any) -> bool | None:
        # `false` is the list's default ("no restriction"), so only `true` is a filter.
        return True if value is True else None

    @field_validator("sort", mode="before")
    @classmethod
    def _sort(cls, value: Any) -> str | None:
        return value if value in SORTS else None

    @field_validator("area_name", mode="before")
    @classmethod
    def _area(cls, value: Any) -> str | None:
        if not isinstance(value, str):
            return None
        text = " ".join(value.split())
        return text if 2 <= len(text) <= AREA_NAME_MAX else None

    @model_validator(mode="after")
    def _ordered_ranges(self) -> "AiFilters":
        if self.length_min is not None and self.length_max is not None:
            if self.length_min > self.length_max:
                self.length_min = None
        if self.ascent_min is not None and self.ascent_max is not None:
            if self.ascent_min > self.ascent_max:
                self.ascent_min = None
        return self

    def as_dict(self) -> dict[str, Any]:
        return self.model_dump(exclude_none=True)


def clean_unsupported(value: Any) -> list[str]:
    items = value if isinstance(value, list) else []
    kept: list[str] = []
    for item in items:
        if not isinstance(item, str):
            continue
        text = " ".join(item.split())[:UNSUPPORTED_ITEM_MAX]
        if text and text not in kept:
            kept.append(text)
    return kept[:UNSUPPORTED_MAX]


def _nullable(schema: dict[str, Any]) -> dict[str, Any]:
    return {"anyOf": [schema, {"type": "null"}]}


FILTER_PROPERTIES: dict[str, Any] = {
    "activity": _nullable({"type": "string", "enum": list(ACTIVITIES)}),
    "length_min": _nullable({"type": "integer", "description": "metres"}),
    "length_max": _nullable({"type": "integer", "description": "metres"}),
    "ascent_min": _nullable({"type": "integer", "description": "metres of climbing"}),
    "ascent_max": _nullable({"type": "integer", "description": "metres of climbing"}),
    "duration_max": _nullable({"type": "integer", "description": "seconds of walking"}),
    "effort": _nullable(
        {
            "type": "array",
            "items": {"type": "integer", "enum": [1, 2, 3, 4]},
            "description": "1 easy, 2 moderate, 3 hard, 4 very hard",
        }
    ),
    "sac_max": _nullable({"type": "string", "enum": list(SAC_SCALES)}),
    "marking_shape": _nullable(
        {"type": "array", "items": {"type": "string", "enum": list(MARKING_SHAPES)}}
    ),
    "marking_color": _nullable(
        {"type": "array", "items": {"type": "string", "enum": list(MARKING_COLORS)}}
    ),
    "loop": _nullable({"type": "boolean", "description": "true: loop; false: one-way"}),
    "has_hut": _nullable({"type": "boolean", "description": "a hut or shelter on the trail"}),
    "has_water": _nullable(
        {"type": "boolean", "description": "a spring or drinking water on the trail"}
    ),
    "sort": _nullable({"type": "string", "enum": list(SORTS)}),
    "area_name": _nullable(
        {"type": "string", "description": "mountain range, park, county or town, as written"}
    ),
}

TOOL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "filters": {
            "type": "object",
            "properties": FILTER_PROPERTIES,
            "required": list(FILTER_PROPERTIES),
            "additionalProperties": False,
        },
        "unsupported": {
            "type": "array",
            "items": {"type": "string"},
            "description": "wishes the filters cannot express, short, in the user's language",
        },
    },
    "required": ["filters", "unsupported"],
    "additionalProperties": False,
}


# --- HTTP models -----------------------------------------------------------------------------


class AiSearchRequest(BaseModel):
    query: str = Field(max_length=2000)
    locale: Literal["ro", "en"] = "ro"
    # Cloudflare Turnstile token; required without an account once Turnstile is configured.
    turnstile_token: str | None = Field(default=None, max_length=4096)


class Chip(BaseModel):
    field: str
    value: Any


class AiSearchResults(BaseModel):
    items: list[TrailSummary]
    next_cursor: str | None


class Quota(BaseModel):
    """The caller's AI searches today; `null` limit and remaining mean "no limit"."""

    limit: int | None
    remaining: int | None
    resets_in_s: int


# Why the answer comes from the regular search instead of the AI: the daily cost ceiling of the
# app is reached, or the provider did not answer.
Fallback = Literal["budget_exhausted", "provider_unavailable"]


class AiSearchResponse(BaseModel):
    filters: dict[str, Any]
    chips: list[Chip]
    unsupported: list[str]
    results: AiSearchResults
    provider: str
    model: str
    fallback: Fallback | None = None
    cached: bool = False
    quota: Quota | None = None


class QuotaResponse(BaseModel):
    signed_in: bool
    # Plan id of the caller (`free` without an account); the web picks "make an account" or
    # "go to Plus" from it, it does not decide anything.
    plan: str
    quota: Quota
    # Without an account, whether the bot check (Turnstile) is on, and the public key for it.
    turnstile_configured: bool
    turnstile_site_key: str | None
