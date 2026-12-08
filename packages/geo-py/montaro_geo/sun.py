"""Sunrise and sunset with the NOAA solar calculator algorithm (accurate to about a minute)."""

import math
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

# Zenith for the apparent sunrise/sunset: the sun's centre 50 arc-minutes below the horizon.
_ZENITH_DEG = 90.833


@dataclass(frozen=True)
class SunTimes:
    """Sunrise and sunset in UTC; `None` when the sun does not rise or set on that day."""

    sunrise: datetime | None
    sunset: datetime | None


def _julian_day(day: date) -> float:
    """Julian day number at 00:00 UTC of `day`."""
    return float(day.toordinal()) + 1721424.5


def _solar_terms(julian_century: float) -> tuple[float, float]:
    """Equation of time (minutes) and solar declination (radians) at a Julian century."""
    t = julian_century
    mean_long = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360.0
    mean_anomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t)
    eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
    anomaly = math.radians(mean_anomaly)
    center = (
        math.sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t))
        + math.sin(2 * anomaly) * (0.019993 - 0.000101 * t)
        + math.sin(3 * anomaly) * 0.000289
    )
    true_long = mean_long + center
    omega = 125.04 - 1934.136 * t
    apparent_long = true_long - 0.00569 - 0.00478 * math.sin(math.radians(omega))
    obliquity = (
        23.0
        + (26.0 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60.0) / 60.0
        + 0.00256 * math.cos(math.radians(omega))
    )
    declination = math.asin(
        math.sin(math.radians(obliquity)) * math.sin(math.radians(apparent_long))
    )
    y = math.tan(math.radians(obliquity) / 2) ** 2
    long_rad = math.radians(mean_long)
    equation_of_time = 4.0 * math.degrees(
        y * math.sin(2 * long_rad)
        - 2 * eccentricity * math.sin(anomaly)
        + 4 * eccentricity * y * math.sin(anomaly) * math.cos(2 * long_rad)
        - 0.5 * y * y * math.sin(4 * long_rad)
        - 1.25 * eccentricity * eccentricity * math.sin(2 * anomaly)
    )
    return equation_of_time, declination


def _event_minutes(day: date, lat: float, lon: float, rising: bool) -> float | None:
    """Minutes after 00:00 UTC of `day` when the sun rises or sets, or `None` (polar day/night)."""
    minutes = 720.0  # first guess: solar noon on the meridian
    for _ in range(2):
        century = (_julian_day(day) - 2451545.0 + minutes / 1440.0) / 36525.0
        equation_of_time, declination = _solar_terms(century)
        lat_rad = math.radians(lat)
        cos_hour_angle = math.cos(math.radians(_ZENITH_DEG)) / (
            math.cos(lat_rad) * math.cos(declination)
        ) - math.tan(lat_rad) * math.tan(declination)
        if not -1.0 <= cos_hour_angle <= 1.0:
            return None
        hour_angle = math.degrees(math.acos(cos_hour_angle))
        noon = 720.0 - 4.0 * lon - equation_of_time
        minutes = noon - hour_angle * 4.0 if rising else noon + hour_angle * 4.0
    return minutes


def sun_times(day: date, lat: float, lon: float) -> SunTimes:
    """Sunrise and sunset (UTC) of the UTC date `day` at `lat`, `lon` (degrees, east positive)."""
    midnight = datetime(day.year, day.month, day.day, tzinfo=UTC)
    events = [_event_minutes(day, lat, lon, rising) for rising in (True, False)]
    sunrise, sunset = (None if e is None else midnight + timedelta(minutes=e) for e in events)
    return SunTimes(sunrise=sunrise, sunset=sunset)
