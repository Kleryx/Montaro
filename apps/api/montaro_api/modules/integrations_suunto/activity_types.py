"""Suunto activity types (`activityId` of a workout) mapped to the Montaro activity types.

Anything not listed, or missing, is `other`. The ids follow the public list of Suunto activity
ids; to verify with the documentation received at approval (#60).
"""

ACTIVITY_TYPES_BY_ID: dict[int, str] = {
    0: "hiking",  # walking
    1: "running",
    2: "bicycle",  # cycling
    11: "hiking",  # hiking
    12: "hiking",  # mountaineering
    21: "running",  # trail running
    22: "running",  # orienteering
    23: "snowshoe",  # snowshoeing
    10: "mtb",  # mountain biking
    26: "ski_touring",  # backcountry skiing
    52: "hiking",  # nordic walking
    82: "bicycle",  # gravel cycling
    83: "bicycle",  # e-bike
}

ACTIVITY_TYPES_BY_NAME: dict[str, str] = {
    "WALKING": "hiking",
    "HIKING": "hiking",
    "TREKKING": "hiking",
    "MOUNTAINEERING": "hiking",
    "NORDIC_WALKING": "hiking",
    "RUNNING": "running",
    "TRAIL_RUNNING": "running",
    "ORIENTEERING": "running",
    "CYCLING": "bicycle",
    "GRAVEL_CYCLING": "bicycle",
    "E_BIKE": "bicycle",
    "MOUNTAIN_BIKING": "mtb",
    "BACKCOUNTRY_SKIING": "ski_touring",
    "SKI_TOURING": "ski_touring",
    "SNOWSHOEING": "snowshoe",
}


def activity_type(activity_id: object = None, name: object = None) -> str:
    """The Montaro type of a Suunto workout; the numeric id wins, then the name, else `other`."""
    if isinstance(activity_id, int) and not isinstance(activity_id, bool):
        found = ACTIVITY_TYPES_BY_ID.get(activity_id)
        if found:
            return found
    if isinstance(name, str) and name.strip():
        key = name.strip().upper().replace(" ", "_").replace("-", "_")
        return ACTIVITY_TYPES_BY_NAME.get(key, "other")
    return "other"
