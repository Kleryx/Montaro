"""GET /api/v1/trails/{slug}/weather-warnings: official warnings for the trail's counties."""

from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from montaro_api.core.db import Database, Document, get_db
from montaro_api.core.errors import AppError
from montaro_api.modules.trails.router import request_locale
from montaro_api.modules.trails.service import get_active_trail_by_slug
from montaro_api.modules.weather_warnings import service
from montaro_api.modules.weather_warnings.schemas import TrailWeatherWarnings, WarningOut
from montaro_api.modules.weather_warnings.settings import get_weather_warnings_settings

router = APIRouter(tags=["weather-warnings"])


def _out(doc: Document, locale: str) -> WarningOut:
    other = "en" if locale == "ro" else "ro"
    return WarningOut(
        event=doc.get(f"event_{locale}") or doc.get(f"event_{other}") or doc["event"],
        level=doc["level"],
        onset=doc.get("onset"),
        expires=doc.get("expires"),
        description=doc.get(f"description_{locale}") or doc.get(f"description_{other}"),
        area_desc=doc.get("area_desc"),
        source=service.SOURCE,
        url=doc.get("url"),
    )


@router.get(
    "/trails/{slug}/weather-warnings",
    response_model=TrailWeatherWarnings,
    responses={503: {"description": "provider_not_configured"}},
)
async def trail_weather_warnings(
    slug: str,
    db: Annotated[Database, Depends(get_db)],
    header_locale: Annotated[str, Depends(request_locale)],
    locale: Annotated[Literal["ro", "en"] | None, Query(description="Language of the texts")] = None,
) -> TrailWeatherWarnings:
    """Active official warnings (yellow, orange, red) for the counties the trail crosses."""
    if not get_weather_warnings_settings().feed_url:
        raise AppError(
            "provider_not_configured", 503, "The weather warnings feed is not configured."
        )
    trail = await get_active_trail_by_slug(db, slug)
    docs = await service.active_for_trail(db, trail["_id"], datetime.now(UTC))
    chosen = locale or header_locale
    return TrailWeatherWarnings(items=[_out(d, chosen if chosen in ("ro", "en") else "ro") for d in docs])
