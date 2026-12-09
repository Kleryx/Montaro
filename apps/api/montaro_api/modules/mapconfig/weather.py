"""Forecast hours of the ECMWF weather layers, read from the index the pipeline publishes.

`montaro-pipelines tiles weather` writes one PMTiles per layer and forecast hour next to
`weather-index.json`. The API reads that index (cached in Redis), drops hours already in the past
and sends the file URLs to the clients. Any problem with the index means no weather: the list of
hours is empty and the clients hide the layers, never a made-up forecast.
"""

import json
import re
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urljoin

import httpx
import structlog
from redis.asyncio import Redis

from montaro_api.core.http import http_client
from montaro_api.modules.mapconfig.settings import MapConfigSettings

LAYERS = ("temp", "wind", "precip", "clouds")
ATTRIBUTION = (
    "Based on data and products of the European Centre for Medium-Range Weather Forecasts "
    "(ECMWF), CC BY 4.0; adapted (colour tiles)"
)
ATTRIBUTION_URL = "https://www.ecmwf.int/en/forecasts/datasets/open-data"
LICENSE = "CC-BY-4.0"
FORMAT = "pmtiles"
# An hour stays listed until it is this old, so the slider starts at the current period.
PAST_GRACE = timedelta(hours=3)

INDEX_CACHE_KEY = "mapconfig:weather_index"
INDEX_CACHE_TTL_S = 120
INDEX_TIMEOUT_S = 5.0
FILE_RE = re.compile(r"^weather-[a-z]+-\d{10}-\d{3}\.pmtiles$")
COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")

log = structlog.get_logger("montaro.mapconfig.weather")


def empty_weather() -> dict[str, Any]:
    return {
        "run": None,
        "format": FORMAT,
        "attribution": ATTRIBUTION,
        "attribution_url": ATTRIBUTION_URL,
        "license": LICENSE,
        "grid_km": None,
        "layers": {},
        "hours": [],
    }


async def fetch_weather_index(settings: MapConfigSettings, redis: Redis) -> dict[str, Any] | None:
    """The published index, or None when it is not configured or cannot be read."""
    url = settings.weather_index_url.strip()
    if not url:
        return None
    cached = await redis.get(INDEX_CACHE_KEY)
    if cached:
        data = json.loads(cached)
        return data if isinstance(data, dict) else None
    index: dict[str, Any] | None = None
    try:
        async with http_client(timeout=INDEX_TIMEOUT_S) as client:
            response = await client.get(url)
        if response.status_code == 200:
            body = response.json()
            index = body if isinstance(body, dict) else None
        else:
            log.warning("weather_index_unavailable", status=response.status_code)
    except (httpx.HTTPError, ValueError) as exc:
        log.warning("weather_index_unavailable", error=type(exc).__name__)
    # A missing index is cached too ("null"), so a broken store is not hit on every request.
    await redis.set(INDEX_CACHE_KEY, json.dumps(index), ex=INDEX_CACHE_TTL_S)
    return index


def _parse_time(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _legend(raw: Any) -> list[dict[str, Any]] | None:
    if not isinstance(raw, list) or not raw:
        return None
    stops: list[dict[str, Any]] = []
    for stop in raw:
        if not isinstance(stop, dict):
            return None
        value, color, opacity = stop.get("value"), stop.get("color"), stop.get("opacity")
        if not isinstance(value, int | float) or not isinstance(color, str):
            return None
        if not COLOR_RE.match(color) or not isinstance(opacity, int | float):
            return None
        stops.append({"value": float(value), "color": color, "opacity": float(opacity)})
    return stops


def build_weather(
    settings: MapConfigSettings, index: dict[str, Any] | None, now: datetime | None = None
) -> dict[str, Any]:
    """The `weather` part of the map config; empty when there is no usable index."""
    result = empty_weather()
    run = _parse_time(index.get("run")) if index else None
    if index is None or run is None:
        return result
    base = settings.weather_index_url.strip()
    cutoff = (now or datetime.now(UTC)) - PAST_GRACE

    layers: dict[str, Any] = {}
    raw_layers = index.get("layers")
    for name in LAYERS:
        raw = raw_layers.get(name) if isinstance(raw_layers, dict) else None
        if not isinstance(raw, dict) or not isinstance(raw.get("unit"), str):
            continue
        legend = _legend(raw.get("legend"))
        if legend is None:
            continue
        period = raw.get("period_hours")
        layers[name] = {
            "unit": raw["unit"],
            "legend": legend,
            "period_hours": period if isinstance(period, int) else None,
        }

    hours: list[dict[str, Any]] = []
    raw_hours = index.get("hours")
    for hour in raw_hours if isinstance(raw_hours, list) else []:
        if not isinstance(hour, dict):
            continue
        valid = _parse_time(hour.get("valid_time"))
        step = hour.get("step")
        files = hour.get("files")
        if valid is None or not isinstance(step, int) or not isinstance(files, dict):
            continue
        if valid < cutoff:
            continue
        sources = {
            name: urljoin(base, files[name])
            for name in layers
            if isinstance(files.get(name), str) and FILE_RE.match(files[name])
        }
        if sources:
            hours.append({"step": step, "valid_time": _iso(valid), "sources": sources})

    if not hours:
        return result
    grid_km = index.get("grid_km")
    result.update(
        run=_iso(run),
        grid_km=grid_km if isinstance(grid_km, int | float) else None,
        layers={name: layers[name] for name in layers if any(name in h["sources"] for h in hours)},
        hours=sorted(hours, key=lambda h: h["valid_time"]),
    )
    return result
