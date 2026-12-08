"""Gear rules on synthetic inputs: no database, no network."""

from datetime import UTC, date, datetime
from typing import Any

import pytest
from montaro_api.modules.gear import rules
from montaro_api.modules.gear.rules import GearInputs, WeatherFacts

SUMMER = date(2026, 7, 15)
WINTER = date(2026, 1, 14)
# Sunset in the Carpathians in mid July is about 18:20 UTC (21:20 in Romania).
SUNSET_SUMMER = datetime(2026, 7, 15, 18, 20, tzinfo=UTC)
SUNSET_WINTER = datetime(2026, 1, 14, 14, 40, tzinfo=UTC)  # 16:40 in Romania
MILD = WeatherFacts(max_temp_c=18, min_temp_c=14, feels_like_c=15, precip_prob_pct=5, precip_mm=0)


def inputs(**overrides: Any) -> GearInputs:
    values: dict[str, Any] = {
        "day": SUMMER,
        "duration_s": 4 * 3600,
        "max_ele_m": 900,
        "descent_m": 300,
        "activity": "hiking",
        "with_kids": False,
        "with_dog": False,
        "weather": MILD,
        "sunset": SUNSET_SUMMER,
    }
    return GearInputs(**{**values, **overrides})


def categories(**overrides: Any) -> dict[str, str]:
    return {r.item_key: r.category for r in rules.evaluate(inputs(**overrides)).items}


def reasons(item: str, **overrides: Any) -> dict[str, dict[str, Any]]:
    result = rules.evaluate(inputs(**overrides))
    found = next((r for r in result.items if r.item_key == item), None)
    return {} if found is None else {x.code: x.params for x in found.reasons}


# --- the file ---


def test_rules_file_is_valid_and_versioned() -> None:
    data = rules.load_rules()
    assert data["version"] == "2026-12"
    for item in data["items"].values():
        assert item["name"]["ro"]
        assert item["name"]["en"]


def test_unknown_condition_is_refused() -> None:
    bad = {
        "version": "x",
        "items": {
            "a": {
                "name": {"ro": "a", "en": "a"},
                "reasons": [{"code": "c", "category": "optional", "when": {"nope": 1}}],
            }
        },
    }
    with pytest.raises(rules.RulesError):
        rules._validate(bad)


def test_romanian_names_use_comma_diacritics() -> None:
    for item in rules.load_rules()["items"].values():
        for text in item["name"].values():
            assert not any(c in text for c in "şţŞŢ")


def test_no_brands_or_links_in_the_rules() -> None:
    text = rules.RULES_FILE.read_text(encoding="utf-8").lower()
    assert "http" not in text
    assert "www." not in text


# --- the minimum rules ---


def test_always_essentials() -> None:
    found = categories()
    for key in ("water", "first_aid", "emergency_blanket", "power_bank", "offline_map"):
        assert found[key] == "essential"
    assert reasons("water")["duration_hours"] == {"hours": 4.0}


def test_water_adds_heat_from_25_degrees() -> None:
    assert "heat" not in reasons("water", weather=WeatherFacts(max_temp_c=24.9))
    assert reasons("water", weather=WeatherFacts(max_temp_c=25))["heat"] == {"max_temp_c": 25}


def test_headlamp_essential_when_finishing_after_sunset_minus_60_minutes() -> None:
    # 08:00 + 9.6 h x 1.2 would be late; use a winter day: sunset 16:40, 6 h x 1.2 -> 15:12.
    early = inputs(day=WINTER, duration_s=5 * 3600, sunset=SUNSET_WINTER)
    assert {r.item_key: r.category for r in rules.evaluate(early).items}[
        "headlamp"
    ] == "recommended"
    # 6.5 h x 1.2 = 7.8 h -> 15:48, after 16:40 - 60 min = 15:40.
    late = inputs(day=WINTER, duration_s=int(6.5 * 3600), sunset=SUNSET_WINTER)
    found = rules.evaluate(late)
    headlamp = next(r for r in found.items if r.item_key == "headlamp")
    assert headlamp.category == "essential"
    assert headlamp.reasons[0].code == "ends_after_sunset"
    assert headlamp.reasons[0].params == {"end": "15:48", "sunset": "16:40"}


def test_headlamp_essential_from_6_hours() -> None:
    assert categories(duration_s=6 * 3600)["headlamp"] == "essential"
    assert reasons("headlamp", duration_s=6 * 3600)["long_day"] == {"hours": 6.0}
    assert categories(duration_s=5 * 3600 + 59 * 60)["headlamp"] == "recommended"


def test_headlamp_without_duration_or_sunset_is_only_recommended() -> None:
    assert categories(duration_s=None, sunset=None)["headlamp"] == "recommended"


@pytest.mark.parametrize(
    ("weather", "code"),
    [
        (WeatherFacts(precip_prob_pct=30), "rain_likely"),
        (WeatherFacts(precip_mm=1), "rain_amount"),
    ],
)
def test_rain_jacket_from_the_forecast(weather: WeatherFacts, code: str) -> None:
    assert categories(weather=weather)["rain_jacket"] == "essential"
    assert code in reasons("rain_jacket", weather=weather)


def test_rain_jacket_just_below_the_thresholds_is_optional() -> None:
    weather = WeatherFacts(precip_prob_pct=29, precip_mm=0.9)
    assert categories(weather=weather)["rain_jacket"] == "optional"


def test_rain_jacket_from_1500_meters() -> None:
    assert categories(max_ele_m=1500)["rain_jacket"] == "essential"
    assert reasons("rain_jacket", max_ele_m=1500)["high_altitude"] == {"max_ele_m": 1500}
    assert categories(max_ele_m=1499)["rain_jacket"] == "optional"


def test_warm_layer() -> None:
    assert categories(weather=WeatherFacts(min_temp_c=10))["warm_layer"] == "essential"
    assert "warm_layer" not in categories(weather=WeatherFacts(min_temp_c=10.1))
    assert categories(max_ele_m=1800)["warm_layer"] == "essential"


def test_hat_and_gloves() -> None:
    assert categories(day=WINTER)["hat_gloves"] == "essential"
    assert reasons("hat_gloves", day=WINTER)["winter"] == {}
    cold = WeatherFacts(feels_like_c=3)
    assert reasons("hat_gloves", weather=cold)["feels_like_cold"] == {"feels_like_c": 3}
    assert "hat_gloves" not in categories(weather=WeatherFacts(feels_like_c=3.1))


def test_sun_protection_and_poles() -> None:
    assert categories()["sun_protection"] == "recommended"  # summer
    assert "sun_protection" not in categories(day=WINTER, max_ele_m=1400)
    assert categories(day=WINTER, max_ele_m=1500)["sun_protection"] == "recommended"
    assert categories(descent_m=800)["trekking_poles"] == "recommended"
    assert "trekking_poles" not in categories(descent_m=799)


def test_microspikes_from_november_to_april_above_1200() -> None:
    assert categories(day=WINTER, max_ele_m=1200)["microspikes"] == "recommended"
    assert reasons("microspikes", day=WINTER, max_ele_m=1200)["possible_ice"] == {"max_ele_m": 1200}
    assert "microspikes" not in categories(day=WINTER, max_ele_m=1199)
    assert "microspikes" not in categories(day=date(2026, 5, 10), max_ele_m=2000)
    assert "microspikes" in categories(day=date(2026, 11, 1), max_ele_m=2000)
    assert "microspikes" in categories(day=date(2026, 4, 30), max_ele_m=2000)


def test_kids_and_dog_options() -> None:
    base = categories()
    assert not {"kids_spare_clothes", "snacks", "dog_water", "leash"} & base.keys()
    kids = categories(with_kids=True)
    assert kids["kids_spare_clothes"] == kids["snacks"] == "recommended"
    dog = categories(with_dog=True)
    assert dog["dog_water"] == dog["leash"] == "recommended"
    assert "sheepdogs_and_park_rules" in reasons("leash", with_dog=True)


def test_via_ferrata_only_as_a_list() -> None:
    found = categories(activity="via_ferrata")
    assert found["via_ferrata_set"] == found["helmet"] == "essential"
    assert "helmet" not in categories(activity="hiking")
    assert "helmet" not in categories(activity=None)


# --- the forecast is missing ---


def test_without_forecast_the_weather_rules_say_forecast_unavailable() -> None:
    found = rules.evaluate(inputs(weather=None, max_ele_m=900))
    by_key = {r.item_key: r for r in found.items}
    assert found.facts["forecast_available"] is False
    for key in ("water", "rain_jacket", "warm_layer", "hat_gloves"):
        assert "forecast_unavailable" in [x.code for x in by_key[key].reasons]
    assert by_key["rain_jacket"].category == "essential"
    assert by_key["warm_layer"].category == "recommended"
    # The rules that do not look at the weather are unchanged.
    assert "forecast_unavailable" not in [x.code for x in by_key["first_aid"].reasons]


def test_with_forecast_no_item_says_forecast_unavailable() -> None:
    for item in rules.evaluate(inputs()).items:
        assert "forecast_unavailable" not in [r.code for r in item.reasons]


def test_weather_rules_are_not_applied_without_forecast() -> None:
    found = reasons("water", weather=None)
    assert "heat" not in found
    assert "duration_hours" in found


# --- unknown data ---


def test_unknown_values_never_satisfy_a_condition() -> None:
    found = categories(duration_s=None, max_ele_m=None, descent_m=None, weather=MILD)
    assert "trekking_poles" not in found
    assert "microspikes" not in found
    assert found["rain_jacket"] == "optional"
    assert "duration_hours" in reasons("water", duration_s=None)
    assert reasons("water", duration_s=None)["duration_hours"] == {"hours": None}


# --- seasons and determinism ---


@pytest.mark.parametrize(
    ("month", "season"),
    [(12, "winter"), (1, "winter"), (2, "winter"), (3, "spring"), (5, "spring"),
     (6, "summer"), (8, "summer"), (9, "autumn"), (11, "autumn")],
)  # fmt: skip
def test_seasons_follow_the_month(month: int, season: str) -> None:
    assert inputs(day=date(2026, month, 10)).season == season


def test_same_inputs_give_the_same_result() -> None:
    first = rules.evaluate(inputs(day=WINTER, max_ele_m=2100, with_dog=True))
    for _ in range(5):
        assert rules.evaluate(inputs(day=WINTER, max_ele_m=2100, with_dog=True)) == first


def test_order_follows_the_rules_file() -> None:
    keys = [r.item_key for r in rules.evaluate(inputs(with_kids=True, with_dog=True)).items]
    file_order = list(rules.load_rules()["items"])
    assert keys == [k for k in file_order if k in keys]
