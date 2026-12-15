"""The catalog of achievements: ids, groups, metrics and targets. Texts live in the i18n files.

Rules of the catalog: every condition is a plain total or a "best ever" figure that cannot be
earned by rushing or by taking risks. There are no speed, ridge-time, solo, winter-on-closed-trail
or ranking achievements, and nothing here compares users with each other.
"""

from dataclasses import dataclass

TIERS = ("bronze", "silver", "gold", "platinum", "diamond")


@dataclass(frozen=True)
class Definition:
    id: str
    group: str
    metric: str  # key in `service.METRICS`, optionally `name:param`
    target: float
    unit: str  # count | km | m | h | weeks | months | years
    tier: str  # bronze | silver | gold | platinum | diamond | special


GROUPS = (
    "peaks",
    "repeat",
    "altitude",
    "specific",
    "massifs",
    "distance",
    "ascent",
    "activities",
    "seasons",
    "streaks",
    "types",
    "time",
)

# Massifs matched by the normalized name of an `areas` document of kind `massif`.
MASSIFS = (
    "retezat", "fagaras", "bucegi", "piatra craiului", "rodna", "parang", "ceahlau",
    "calimani", "ciucas", "piatra mare", "baiului", "vladeasa", "tarcu", "semenic", "hasmas",
)  # fmt: skip

# Well-known peaks: (key, normalized name fragment, minimum elevation in m). The minimum keeps
# a namesake lower down from counting. A peak whose name is spelled differently in the data
# simply does not match: the achievement stays locked, nothing is invented.
SPECIFIC_PEAKS = (
    ("moldoveanu", "moldoveanu", 2400),
    ("negoiu", "negoiu", 2400),
    ("omu", "omu", 2300),
    ("peleaga", "peleaga", 2300),
    ("parangul_mare", "parangul mare", 2000),
    ("pietrosul_rodnei", "pietrosul rodnei", 2200),
    ("toaca", "toaca", 1800),
    ("la_om", "la om", 2100),
)  # fmt: skip

LADDERS: list[tuple[str, str, str, tuple[float, ...]]] = [
    # (group, metric, unit, targets)
    ("peaks", "peaks_distinct", "count", (1, 3, 5, 10, 15, 25, 50, 75, 100)),
    ("repeat", "peak_max_visits", "count", (3, 5, 10)),
    ("altitude", "max_ele", "m", (1000, 1500, 2000, 2300, 2500)),
    ("altitude", "peaks_above:2000", "count", (1, 5, 10, 25)),
    ("altitude", "peaks_above:1500", "count", (5, 10, 25)),
    ("massifs", "massifs_count", "count", (3, 5, 10)),
    ("distance", "dist_total_km", "km", (50, 100, 250, 500, 1000, 2500)),
    ("distance", "dist_single_km", "km", (10, 20, 30)),
    ("ascent", "ascent_total_m", "m", (1000, 5000, 10000, 25000, 50000, 100000)),
    ("ascent", "ascent_single_m", "m", (500, 1000, 1500)),
    ("activities", "activities_count", "count", (1, 5, 10, 25, 50, 100, 250)),
    ("activities", "peaks_per_activity", "count", (2, 3)),
    ("activities", "trails_distinct", "count", (5, 10, 25)),
    ("activities", "trail_activities", "count", (5, 25)),
    ("seasons", "months_distinct", "months", (6, 12)),
    ("seasons", "years_active", "years", (2, 3, 5)),
    ("streaks", "week_streak", "weeks", (2, 4, 8, 12)),
    ("streaks", "month_streak", "months", (3, 6, 12)),
    ("types", "types_distinct", "count", (2, 3, 4)),
    ("types", "type_count:hiking", "count", (10, 50)),
    ("time", "hours_total", "h", (10, 50, 100, 250)),
    ("time", "hours_single", "h", (4, 8)),
]  # fmt: skip


def _tier(index: int, size: int) -> str:
    if size == 1:
        return "special"
    return TIERS[min(len(TIERS) - 1, index * len(TIERS) // size)]


def _number_id(value: float) -> str:
    return str(int(value))


def _build() -> tuple[Definition, ...]:
    items: list[Definition] = []
    for group, metric, unit, targets in LADDERS:
        for index, target in enumerate(targets):
            name = metric.replace(":", "_")
            items.append(
                Definition(
                    id=f"{name}_{_number_id(target)}",
                    group=group,
                    metric=metric,
                    target=target,
                    unit=unit,
                    tier=_tier(index, len(targets)),
                )
            )
    for key, _fragment, _min_ele in SPECIFIC_PEAKS:
        items.append(Definition(f"peak_{key}", "specific", f"peak:{key}", 1, "count", "special"))
    for key in MASSIFS:
        slug = key.replace(" ", "_")
        items.append(Definition(f"massif_{slug}", "massifs", f"massif:{key}", 1, "count", "special"))
    for season in ("spring", "summer", "autumn"):
        items.append(Definition(f"season_{season}", "seasons", f"season_peaks:{season}", 1, "count", "special"))
    items.append(Definition("seasons_three", "seasons", "season_year", 3, "count", "special"))
    items.append(Definition("type_running_10", "types", "type_count:running", 10, "count", "special"))
    items.append(Definition("type_bicycle_10", "types", "type_count:bicycle", 10, "count", "special"))
    items.append(Definition("type_mtb_10", "types", "type_count:mtb", 10, "count", "special"))
    items.append(Definition("type_snowshoe_1", "types", "type_count:snowshoe", 1, "count", "special"))
    ids = [i.id for i in items]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate achievement ids")
    return tuple(items)


CATALOG: tuple[Definition, ...] = _build()
BY_ID = {d.id: d for d in CATALOG}
