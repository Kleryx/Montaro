"""Strava activity types -> Montaro activity types."""

TYPE_MAP: dict[str, str] = {
    "Hike": "hiking",
    "Run": "running",
    "TrailRun": "running",
    "MountainBikeRide": "mtb",
    "Ride": "bicycle",
    "BackcountrySki": "ski_touring",
    "Snowshoe": "snowshoe",
}


def montaro_type(strava_type: str | None) -> str:
    """The Montaro type; anything not listed (or missing) is `other`."""
    return TYPE_MAP.get(strava_type or "", "other")
