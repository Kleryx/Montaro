"""Polar sport names (AccessLink `sport`) mapped to the Montaro activity types."""

SPORT_TYPES: dict[str, str] = {
    "HIKING": "hiking",
    "WALKING": "hiking",
    "NORDIC_WALKING": "hiking",
    "TREKKING": "hiking",
    "MOUNTAINEERING": "hiking",
    "RUNNING": "running",
    "TRAIL_RUNNING": "running",
    "JOGGING": "running",
    "ROAD_RUNNING": "running",
    "TREADMILL_RUNNING": "running",
    "ORIENTEERING": "running",
    "CYCLING": "bicycle",
    "ROAD_BIKING": "bicycle",
    "ROAD_CYCLING": "bicycle",
    "GRAVEL_CYCLING": "bicycle",
    "BIKING": "bicycle",
    "E_BIKE": "bicycle",
    "MOUNTAIN_BIKING": "mtb",
    "MOUNTAIN_BIKE": "mtb",
    "BACKCOUNTRY_SKIING": "ski_touring",
    "SKI_TOURING": "ski_touring",
    "SNOWSHOEING": "snowshoe",
    "SNOWSHOE": "snowshoe",
}


def activity_type(sport: str | None) -> str:
    """The Montaro type of a Polar sport; anything unknown or missing is `other`."""
    if not sport:
        return "other"
    return SPORT_TYPES.get(sport.strip().upper().replace(" ", "_").replace("-", "_"), "other")
