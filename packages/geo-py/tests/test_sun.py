"""Sunrise and sunset against reference values (an independent calculator), tolerance 2 minutes."""

from datetime import UTC, date, datetime

import pytest
from montaro_geo.sun import sun_times

TOLERANCE_S = 120

# (day, lat, lon, sunrise UTC, sunset UTC): places and dates across Romania and the year.
CASES = [
    (date(2026, 6, 21), 45.40, 25.45, "02:29:49", "18:10:12"),
    (date(2026, 12, 21), 45.40, 25.45, "05:54:39", "14:37:47"),
    (date(2026, 3, 20), 44.43, 26.10, "04:18:35", "16:27:34"),
    (date(2026, 9, 23), 47.16, 27.59, "03:57:44", "16:06:19"),
    (date(2026, 12, 8), 46.77, 23.59, "05:57:22", "14:37:36"),
    (date(2026, 7, 15), 45.75, 21.23, "03:00:04", "18:22:06"),
    (date(2026, 5, 1), 47.65, 26.25, "02:57:31", "17:26:41"),
    (date(2026, 1, 10), 44.18, 28.65, "05:39:25", "14:46:21"),
    (date(2026, 10, 31), 45.60, 24.60, "04:59:49", "15:10:35"),
    (date(2026, 4, 2), 46.00, 25.00, "03:57:47", "16:49:22"),
]


def at(day: date, clock: str) -> datetime:
    hour, minute, second = (int(part) for part in clock.split(":"))
    return datetime(day.year, day.month, day.day, hour, minute, second, tzinfo=UTC)


@pytest.mark.parametrize(("day", "lat", "lon", "sunrise", "sunset"), CASES)
def test_matches_reference(day: date, lat: float, lon: float, sunrise: str, sunset: str) -> None:
    times = sun_times(day, lat, lon)
    assert times.sunrise is not None
    assert times.sunset is not None
    assert abs((times.sunrise - at(day, sunrise)).total_seconds()) <= TOLERANCE_S
    assert abs((times.sunset - at(day, sunset)).total_seconds()) <= TOLERANCE_S


def test_times_are_utc_and_ordered() -> None:
    times = sun_times(date(2026, 8, 1), 45.5, 25.5)
    assert times.sunrise is not None
    assert times.sunset is not None
    assert times.sunrise.utcoffset() is not None
    assert times.sunrise < times.sunset


def test_polar_night_and_midnight_sun_have_no_times() -> None:
    assert sun_times(date(2026, 12, 21), 80.0, 10.0).sunrise is None
    assert sun_times(date(2026, 6, 21), 80.0, 10.0).sunset is None


def test_days_get_longer_towards_summer() -> None:
    def length(day: date) -> float:
        times = sun_times(day, 45.4, 25.45)
        assert times.sunrise is not None
        assert times.sunset is not None
        return (times.sunset - times.sunrise).total_seconds()

    assert length(date(2026, 12, 21)) < length(date(2026, 3, 20)) < length(date(2026, 6, 21))
