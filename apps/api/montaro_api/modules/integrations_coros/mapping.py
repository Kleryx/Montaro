"""COROS sport modes -> Montaro activity types (to be re-checked against the partner documentation).

The mode of a COROS workout is a number. Anything missing from the table is decided by the sport
inside the FIT file, and `other` when that is unknown too.
"""

MODE_TYPES: dict[int, str] = {
    8: "running",  # outdoor run
    9: "bicycle",  # outdoor bike
    15: "running",  # trail run
    16: "hiking",  # hike
}


def map_mode(mode: object) -> str | None:
    """The Montaro type of a COROS mode, or `None` when the table does not know it."""
    return MODE_TYPES.get(mode) if isinstance(mode, int) and not isinstance(mode, bool) else None


def resolve_type(mode: object, fit_type: str) -> str:
    """The table first; a cycling FIT with the mountain sub-sport is `mtb`; else the FIT's type."""
    mapped = map_mode(mode)
    if mapped is None:
        return fit_type
    if mapped == "bicycle" and fit_type == "mtb":
        return "mtb"
    return mapped
