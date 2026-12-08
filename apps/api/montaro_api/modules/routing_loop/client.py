"""GraphHopper `round_trip` request: one start point, a target distance and a seed."""

from typing import Any

import httpx

from montaro_api.core.errors import AppError
from montaro_api.core.http import http_client
from montaro_api.modules.routing.client import _hint_message, build_request, unavailable
from montaro_api.modules.routing.schemas import Waypoint
from montaro_api.modules.routing.settings import RoutingSettings


def build_loop_request(profile: str, start: Waypoint, length_m: int, seed: int) -> dict[str, Any]:
    body = build_request(profile, [(start.lon, start.lat)], True, True)
    body["algorithm"] = "round_trip"
    body["round_trip.distance"] = length_m
    body["round_trip.seed"] = seed
    return body


async def request_loop(
    settings: RoutingSettings, profile: str, start: Waypoint, length_m: int, seed: int
) -> dict[str, Any]:
    """The first GraphHopper path (raw JSON) of a round trip, or the matching `AppError`."""
    if not settings.gh_url:
        raise AppError("provider_not_configured", 503, "The routing provider is not configured.")
    url = f"{settings.gh_url.rstrip('/')}/route"
    body = build_loop_request(profile, start, length_m, seed)
    try:
        async with http_client() as http:
            response = await http.post(url, json=body)
    except httpx.HTTPError as exc:  # timeout, connection refused, ...
        raise unavailable() from exc
    if response.status_code >= 500:
        raise unavailable()
    if response.status_code == 400:
        _, index = _hint_message(response)
        if index is not None:
            raise AppError(
                "waypoint_not_snappable",
                422,
                "The start point is too far from any trail or road.",
                {"index": 0},
            )
        raise AppError("no_route", 422, "No loop was found from this point.")
    if response.status_code != 200:
        raise unavailable("The routing provider rejected the request.")
    try:
        data = response.json()
    except ValueError as exc:
        raise unavailable("The routing provider sent an invalid answer.") from exc
    paths = data.get("paths") if isinstance(data, dict) else None
    if not paths:
        raise AppError("no_route", 422, "No loop was found from this point.")
    path: dict[str, Any] = paths[0]
    return path
