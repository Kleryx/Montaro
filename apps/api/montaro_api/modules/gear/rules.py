"""Deterministic gear rules: the inputs of a day out and `rules.yaml` give the recommendations.

Nothing here touches the database or the network. The same inputs always give the same answer,
and an input that is unknown (`None`) never satisfies a condition: it is not read as 0.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml  # type: ignore[import-untyped]  # PyYAML comes with uvicorn[standard]

from montaro_api.modules.weather.providers import RO_TZ

RULES_FILE = Path(__file__).with_name("rules.yaml")
DEPARTURE = time(8, 0)  # Romania time
DURATION_MARGIN = 1.2  # the estimated finish is departure + duration x 1.2
CATEGORIES = ("essential", "recommended", "optional")  # strongest first
SEASONS = {12: "winter", 1: "winter", 2: "winter"}
for _month in (3, 4, 5):
    SEASONS[_month] = "spring"
for _month in (6, 7, 8):
    SEASONS[_month] = "summer"
for _month in (9, 10, 11):
    SEASONS[_month] = "autumn"

# condition name -> expected type of its value in rules.yaml
CONDITIONS: dict[str, type] = {
    "forecast_available": bool,
    "duration_hours_gte": float,
    "finish_after_sunset_minus_min": float,
    "max_ele_m_gte": float,
    "descent_m_gte": float,
    "max_temp_c_gte": float,
    "min_temp_c_lte": float,
    "feels_like_c_lte": float,
    "precip_prob_pct_gte": float,
    "precip_mm_gte": float,
    "seasons": list,
    "months": list,
    "activities": list,
    "with_kids": bool,
    "with_dog": bool,
}


class RulesError(ValueError):
    """`rules.yaml` is not valid."""


@dataclass(frozen=True)
class WeatherFacts:
    """What the rules need from a forecast. Each value is `None` when the provider lacks it."""

    max_temp_c: float | None = None
    min_temp_c: float | None = None
    feels_like_c: float | None = None
    precip_prob_pct: float | None = None
    precip_mm: float | None = None


@dataclass(frozen=True)
class GearInputs:
    day: date
    duration_s: int | None
    max_ele_m: float | None
    descent_m: float | None
    activity: str | None
    with_kids: bool
    with_dog: bool
    # `None` when no forecast could be used (out of range, provider failure or not configured).
    weather: WeatherFacts | None
    # Sunset of the day at the start of the route, in UTC; `None` when unknown.
    sunset: datetime | None

    @property
    def season(self) -> str:
        return SEASONS[self.day.month]


@dataclass(frozen=True)
class Reason:
    code: str
    params: dict[str, Any]


@dataclass(frozen=True)
class Recommendation:
    item_key: str
    category: str
    reasons: list[Reason]


@dataclass(frozen=True)
class Evaluation:
    rules_version: str
    items: list[Recommendation]
    facts: dict[str, Any]


def _validate(data: Any) -> dict[str, Any]:
    if not isinstance(data, dict) or not isinstance(data.get("version"), str):
        raise RulesError("rules.yaml needs a string `version`")
    items = data.get("items")
    if not isinstance(items, dict) or not items:
        raise RulesError("rules.yaml needs `items`")
    for key, item in items.items():
        names = item.get("name") or {}
        if not names.get("ro") or not names.get("en"):
            raise RulesError(f"{key}: needs a Romanian and an English name")
        if not item.get("reasons"):
            raise RulesError(f"{key}: needs reasons")
        for reason in item["reasons"]:
            if not reason.get("code") or reason.get("category") not in CATEGORIES:
                raise RulesError(f"{key}: a reason needs a code and a valid category")
            unknown = set(reason.get("when") or {}) - set(CONDITIONS)
            if unknown:
                raise RulesError(f"{key}/{reason['code']}: unknown condition {sorted(unknown)}")
    return data


@lru_cache(maxsize=1)
def load_rules() -> dict[str, Any]:
    return _validate(yaml.safe_load(RULES_FILE.read_text(encoding="utf-8")))


def _local(value: datetime) -> datetime:
    return value.astimezone(RO_TZ)


def _clock(value: datetime) -> str:
    return _local(value).strftime("%H:%M")


def facts_of(inputs: GearInputs) -> dict[str, Any]:
    """Every named value the conditions and the reason parameters can use."""
    hours = None if inputs.duration_s is None else inputs.duration_s / 3600
    end = sunset_local = margin = None
    if inputs.duration_s is not None:
        departure = datetime.combine(inputs.day, DEPARTURE, tzinfo=RO_TZ)
        end = departure + timedelta(seconds=inputs.duration_s * DURATION_MARGIN)
    if inputs.sunset is not None:
        sunset_local = _clock(inputs.sunset)
        if end is not None:
            margin = (inputs.sunset - end).total_seconds() / 60
    weather = inputs.weather
    return {
        "forecast_available": weather is not None,
        "duration_hours": hours,
        "end_local": None if end is None else _clock(end),
        "sunset_local": sunset_local,
        "sunset_margin_min": margin,
        "max_ele_m": None if inputs.max_ele_m is None else round(inputs.max_ele_m),
        "descent_m": None if inputs.descent_m is None else round(inputs.descent_m),
        "max_temp_c": weather.max_temp_c if weather else None,
        "min_temp_c": weather.min_temp_c if weather else None,
        "feels_like_c": weather.feels_like_c if weather else None,
        "precip_prob_pct": weather.precip_prob_pct if weather else None,
        "precip_mm": weather.precip_mm if weather else None,
        "season": inputs.season,
        "month": inputs.day.month,
        "activity": inputs.activity,
        "with_kids": inputs.with_kids,
        "with_dog": inputs.with_dog,
    }


def _holds(condition: str, expected: Any, facts: dict[str, Any]) -> bool:  # noqa: PLR0911
    """One condition. A value that is unknown never satisfies a numeric condition."""

    def number(name: str) -> float | None:
        value = facts[name]
        return None if value is None else float(value)

    def at_least(name: str) -> bool:
        value = number(name)
        return value is not None and bool(value >= expected)

    def at_most(name: str) -> bool:
        value = number(name)
        return value is not None and bool(value <= expected)

    if condition == "forecast_available":
        return bool(bool(facts["forecast_available"]) == expected)
    if condition == "with_kids":
        return bool(bool(facts["with_kids"]) == expected)
    if condition == "with_dog":
        return bool(bool(facts["with_dog"]) == expected)
    if condition == "seasons":
        return facts["season"] in expected
    if condition == "months":
        return facts["month"] in expected
    if condition == "activities":
        return facts["activity"] in expected
    if condition == "finish_after_sunset_minus_min":
        margin = number("sunset_margin_min")
        return margin is not None and bool(margin < expected)
    names = {
        "duration_hours_gte": ("duration_hours", at_least),
        "max_ele_m_gte": ("max_ele_m", at_least),
        "descent_m_gte": ("descent_m", at_least),
        "max_temp_c_gte": ("max_temp_c", at_least),
        "min_temp_c_lte": ("min_temp_c", at_most),
        "feels_like_c_lte": ("feels_like_c", at_most),
        "precip_prob_pct_gte": ("precip_prob_pct", at_least),
        "precip_mm_gte": ("precip_mm", at_least),
    }
    name, test = names[condition]
    return test(name)


def _shown(value: Any) -> Any:
    """A fact as a reason parameter: decimals are rounded for display only."""
    return round(value, 1) if isinstance(value, float) else value


def evaluate(inputs: GearInputs) -> Evaluation:
    rules = load_rules()
    facts = facts_of(inputs)
    out: list[Recommendation] = []
    for key, item in rules["items"].items():
        fired = [
            reason
            for reason in item["reasons"]
            if all(_holds(c, v, facts) for c, v in (reason.get("when") or {}).items())
        ]
        if not fired:
            continue
        category = min((r["category"] for r in fired), key=CATEGORIES.index)
        out.append(
            Recommendation(
                item_key=key,
                category=category,
                reasons=[
                    Reason(
                        r["code"], {p: _shown(facts[f]) for p, f in (r.get("params") or {}).items()}
                    )
                    for r in fired
                ],
            )
        )
    return Evaluation(rules_version=rules["version"], items=out, facts=facts)


def item_names(item_key: str) -> dict[str, str]:
    """The Romanian and English display names of an item."""
    names: dict[str, str] = load_rules()["items"][item_key]["name"]
    return names
