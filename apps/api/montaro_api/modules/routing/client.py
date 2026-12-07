"""GraphHopper client: `POST {MONTARO_ROUTING_GH_URL}/route`.

Nothing is computed without GraphHopper: when it is missing or fails, the error is explicit.
"""

from typing import Any

import httpx

from montaro_api.core.errors import AppError
from montaro_api.core.http import http_client
from montaro_api.modules.routing.settings import RoutingSettings

GH_PROFILES = {"hiking": "hike", "running": "run", "mtb": "mtb", "bicycle": "bike"}
DETAILS = ["surface", "hike_rating", "road_class"]
BIG_ROADS = ("PRIMARY", "SECONDARY", "TERTIARY", "TRUNK")


def unavailable(message: str = "The routing provider is not available.") -> AppError:
    return AppError("routing_unavailable", 503, message)


def custom_model(prefer_marked: bool, avoid_roads: bool) -> dict[str, Any] | None:
    priority: list[dict[str, Any]] = []
    if prefer_marked:
        priority.append({"if": "foot_network == MISSING", "multiply_by": 0.6})
    if avoid_roads:
        condition = " || ".join(f"road_class == {name}" for name in BIG_ROADS)
        priority.append({"if": condition, "multiply_by": 0.3})
    return {"priority": priority} if priority else None


def build_request(
    profile: str, points: list[tuple[float, float]], prefer_marked: bool, avoid_roads: bool
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "profile": GH_PROFILES[profile],
        "points": [[lon, lat] for lon, lat in points],
        "points_encoded": False,
        "elevation": True,
        "instructions": False,
        "details": DETAILS,
        "ch.disable": True,
    }
    model = custom_model(prefer_marked, avoid_roads)
    if model is not None:
        body["custom_model"] = model
    return body


def _hint_message(response: httpx.Response) -> tuple[str, int | None]:
    """The message of a 400 answer and the index of the point it complains about, if any."""
    try:
        data = response.json()
    except ValueError:
        return "", None
    message = str(data.get("message") or "")
    index: int | None = None
    for hint in data.get("hints") or []:
        if isinstance(hint, dict) and isinstance(hint.get("point_index"), int):
            index = hint["point_index"]
            message = message or str(hint.get("message") or "")
            break
    if index is None and message.startswith("Cannot find point "):
        digits = message.removeprefix("Cannot find point ").split(":", 1)[0].strip()
        if digits.isdigit():
            index = int(digits)
    return message, index


async def request_route(
    settings: RoutingSettings,
    profile: str,
    points: list[tuple[float, float]],
    prefer_marked: bool,
    avoid_roads: bool,
) -> dict[str, Any]:
    """The first GraphHopper path (raw JSON), or the matching `AppError`."""
    if not settings.gh_url:
        raise AppError("provider_not_configured", 503, "The routing provider is not configured.")
    url = f"{settings.gh_url.rstrip('/')}/route"
    body = build_request(profile, points, prefer_marked, avoid_roads)
    try:
        async with http_client() as http:
            response = await http.post(url, json=body)
    except httpx.HTTPError as exc:  # timeout, connection refused, ...
        raise unavailable() from exc
    if response.status_code >= 500:
        raise unavailable()
    if response.status_code == 400:
        message, index = _hint_message(response)
        if index is not None:  # "Cannot find point N" or "Point N is out of bounds"
            raise AppError(
                "waypoint_not_snappable",
                422,
                "A waypoint is too far from any trail or road.",
                {"index": index},
            )
        raise AppError("no_route", 422, "No route was found between the waypoints.")
    if response.status_code != 200:
        raise unavailable("The routing provider rejected the request.")
    try:
        data = response.json()
    except ValueError as exc:
        raise unavailable("The routing provider sent an invalid answer.") from exc
    paths = data.get("paths") if isinstance(data, dict) else None
    if not paths:
        raise AppError("no_route", 422, "No route was found between the waypoints.")
    path: dict[str, Any] = paths[0]
    return path
