"""Open-Meteo: request parameters and normalisation of a saved response."""

from datetime import date, datetime, timedelta, timezone

import httpx
import pytest
import respx
from montaro_api.modules.weather.providers import (
    OpenMeteoProvider,
    ProviderError,
    ProviderQuotaError,
)
from montaro_api.modules.weather.settings import WeatherSettings

from .conftest import DAY, fixture

BASE = "https://api.open-meteo.com/v1/forecast"
COMMERCIAL = "https://customer-api.open-meteo.com/v1/forecast"
BUCHAREST = timezone(timedelta(hours=2))


def provider(**settings: object) -> OpenMeteoProvider:
    return OpenMeteoProvider(WeatherSettings(provider="open_meteo", **settings))  # type: ignore[arg-type]


@respx.mock
async def test_request_parameters() -> None:
    route = respx.get(BASE).mock(return_value=httpx.Response(200, json=fixture("open_meteo.json")))
    await provider().forecast(45.4, 25.46, 1250, DAY, 1)
    params = route.calls.last.request.url.params
    assert params["latitude"] == "45.4000"
    assert params["longitude"] == "25.4600"
    assert params["elevation"] == "1250"
    assert params["timezone"] == "Europe/Bucharest"
    assert params["wind_speed_unit"] == "kmh"
    assert params["hourly"] == (
        "temperature_2m,apparent_temperature,precipitation,precipitation_probability,"
        "wind_speed_10m,wind_gusts_10m,weather_code,cape,snow_depth,freezing_level_height,is_day"
    )
    assert params["daily"] == (
        "temperature_2m_min,temperature_2m_max,precipitation_sum,wind_gusts_10m_max,sunrise,sunset"
    )
    assert params["start_date"] == params["end_date"] == "2026-12-08"
    assert "apikey" not in params


@respx.mock
async def test_api_key_switches_to_the_commercial_endpoint() -> None:
    route = respx.get(COMMERCIAL).mock(
        return_value=httpx.Response(200, json=fixture("open_meteo.json"))
    )
    await provider(open_meteo_api_key="secret-key").forecast(45.4, 25.46, None, DAY, 1)
    params = route.calls.last.request.url.params
    assert params["apikey"] == "secret-key"
    assert "elevation" not in params


def test_normalises_the_saved_response() -> None:
    result = OpenMeteoProvider.parse(fixture("open_meteo.json"), DAY)
    assert result.provider.attribution == "Weather data by Open-Meteo.com (CC BY 4.0)"
    assert result.generated_at is None  # the response has no model run time
    assert result.freezing_level_m == 1800.0  # at 12:00
    first, noon, last = result.hourly
    assert first.time == datetime(2026, 12, 8, 11, 0, tzinfo=BUCHAREST)
    assert noon.model_dump(exclude={"time"}) == {
        "temperature_c": -2.5,
        "apparent_temperature_c": -7.0,
        "precipitation_mm": 0.0,
        "precipitation_probability_pct": 10.0,
        "wind_speed_kmh": 25.0,
        "wind_gusts_kmh": 48.0,
        "weather_code": 3,
        "cape_jkg": 0.0,
        "snow_depth_cm": 35.0,  # metres to centimetres
        "is_day": True,
    }
    # Missing values stay unknown, never 0.
    assert last.apparent_temperature_c is None
    assert last.precipitation_probability_pct is None
    assert last.cape_jkg is None
    assert last.is_day is False
    assert last.weather_code == 71
    day = result.daily[0]
    assert (day.date, day.temperature_min_c, day.temperature_max_c) == (DAY, -6.0, -1.5)
    assert (day.precipitation_sum_mm, day.wind_gusts_max_kmh) == (0.2, 50.0)
    assert day.sunrise == datetime(2026, 12, 8, 7, 35, tzinfo=BUCHAREST)
    assert day.sunset == datetime(2026, 12, 8, 16, 40, tzinfo=BUCHAREST)


def test_missing_blocks_give_unknown_values() -> None:
    result = OpenMeteoProvider.parse(
        {"hourly": {"time": ["2026-12-08T12:00"], "temperature_2m": [1.0]}}, DAY
    )
    assert result.hourly[0].temperature_c == 1.0
    assert result.hourly[0].wind_speed_kmh is None
    assert result.freezing_level_m is None
    assert result.daily == []


def test_summer_times_get_the_summer_offset() -> None:
    payload = {"hourly": {"time": ["2026-07-14T12:00"]}}
    result = OpenMeteoProvider.parse(payload, date(2026, 7, 14))
    assert result.hourly[0].time.utcoffset() == timedelta(hours=3)


@respx.mock
@pytest.mark.parametrize(
    ("response", "error"),
    [
        (httpx.Response(500), ProviderError),
        (httpx.Response(429), ProviderQuotaError),
        (httpx.Response(200, text="not json"), ProviderError),
        (httpx.Response(200, json=[1, 2]), ProviderError),
        (httpx.ConnectError("down"), ProviderError),
    ],
)
async def test_failures_become_provider_errors(
    response: httpx.Response | Exception, error: type[Exception]
) -> None:
    if isinstance(response, Exception):
        respx.get(BASE).mock(side_effect=response)
    else:
        respx.get(BASE).mock(return_value=response)
    with pytest.raises(error):
        await provider().forecast(45.4, 25.46, 1250, DAY, 1)
