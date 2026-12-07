"""MET Norway: request headers and normalisation of a saved response."""

from datetime import UTC, datetime, timedelta, timezone

import httpx
import pytest
import respx
from montaro_api.core.errors import AppError
from montaro_api.modules.weather.providers import (
    MetNorwayProvider,
    NotModifiedError,
    ProviderError,
    get_provider,
    met_symbol_to_wmo,
)
from montaro_api.modules.weather.settings import WeatherSettings

from .conftest import DAY, fixture

URL = "https://api.met.no/weatherapi/locationforecast/2.0/complete"
BUCHAREST = timezone(timedelta(hours=2))


def provider() -> MetNorwayProvider:
    return MetNorwayProvider(
        WeatherSettings(provider="met_norway", met_contact="ops@montaro.example")
    )


@respx.mock
async def test_sends_user_agent_and_location() -> None:
    route = respx.get(URL).mock(return_value=httpx.Response(200, json=fixture("met_norway.json")))
    await provider().forecast(45.4, 25.46, 1250, DAY, 1)
    request = route.calls.last.request
    assert request.headers["User-Agent"] == "Montaro/1.0 ops@montaro.example"
    assert "If-Modified-Since" not in request.headers
    assert dict(request.url.params) == {"lat": "45.4000", "lon": "25.4600", "altitude": "1250"}


@respx.mock
async def test_sends_if_modified_since_and_reads_expires() -> None:
    last_modified = "Mon, 08 Dec 2026 06:00:00 GMT"
    expires = "Mon, 08 Dec 2026 07:30:00 GMT"
    respx.get(URL).mock(
        return_value=httpx.Response(200, json=fixture("met_norway.json"), headers={
            "Last-Modified": last_modified, "Expires": expires,
        })
    )  # fmt: skip
    result = await provider().forecast(45.4, 25.46, 1250, DAY, 1)
    assert result.last_modified == last_modified
    assert result.expires_at == datetime(2026, 12, 8, 7, 30, tzinfo=UTC)

    route = respx.get(URL).mock(
        return_value=httpx.Response(304, headers={"Expires": "Mon, 08 Dec 2026 08:30:00 GMT"})
    )
    with pytest.raises(NotModifiedError) as unchanged:
        await provider().forecast(45.4, 25.46, 1250, DAY, 1, if_modified_since=last_modified)
    assert route.calls.last.request.headers["If-Modified-Since"] == last_modified
    assert unchanged.value.expires_at is not None


def test_normalises_the_saved_response() -> None:
    result = MetNorwayProvider.parse(fixture("met_norway.json"), DAY, 1)
    assert result.provider.attribution == "Weather forecast from MET Norway (CC BY 4.0)"
    assert result.generated_at == datetime(2026, 12, 8, 6, 0, tzinfo=UTC)
    assert result.freezing_level_m is None
    # Hours of the next day are left out; times are shown in Romania.
    assert [h.time.hour for h in result.hourly] == [11, 12, 13, 14]
    first, second, third, fourth = result.hourly
    assert first.time.utcoffset() == timedelta(hours=2)
    assert first.temperature_c == -2.5
    assert first.wind_speed_kmh == 18.0  # 5 m/s
    assert first.wind_gusts_kmh == 36.0  # 10 m/s
    assert (first.weather_code, first.is_day) == (2, True)
    assert first.precipitation_mm == 0.0
    assert first.precipitation_probability_pct == 10.0
    assert second.weather_code == 95  # any symbol with thunder
    assert second.wind_speed_kmh == 27.0
    assert second.wind_gusts_kmh is None  # not given, not 0
    assert second.precipitation_probability_pct is None
    assert (third.weather_code, third.is_day) == (85, False)
    assert third.wind_gusts_kmh == 15.1  # 4.2 m/s
    assert fourth.weather_code is None  # "sleet" has no mapping: unknown
    assert fourth.is_day is None
    assert fourth.precipitation_mm is None
    for hour in result.hourly:
        # Values MET does not give are always unknown.
        assert hour.apparent_temperature_c is None
        assert hour.cape_jkg is None
        assert hour.snow_depth_cm is None


def test_daily_values_come_from_the_hours() -> None:
    day = MetNorwayProvider.parse(fixture("met_norway.json"), DAY, 1).daily[0]
    assert (day.temperature_min_c, day.temperature_max_c) == (-5.0, -2.0)
    assert day.precipitation_sum_mm == 0.7
    assert day.wind_gusts_max_kmh == 36.0
    assert day.sunrise is None
    assert day.sunset is None


@pytest.mark.parametrize(
    ("symbol", "code"),
    [
        ("clearsky_day", 0), ("fair_night", 1), ("partlycloudy_day", 2), ("cloudy", 3),
        ("fog", 45), ("lightrain", 61), ("rain", 63), ("heavyrain", 65),
        ("lightrainshowers_day", 80), ("rainshowers_night", 81), ("heavyrainshowers_day", 82),
        ("lightsnow", 71), ("snow", 73), ("heavysnow", 75), ("snowshowers_day", 85),
        ("rainandthunder", 95), ("heavysnowshowersandthunder_night", 95),
        ("lightssleetshowersandthunder_day", 95),
        ("sleet", None), ("", None), (None, None),
    ],
)  # fmt: skip
def test_symbol_mapping(symbol: str | None, code: int | None) -> None:
    assert met_symbol_to_wmo(symbol) == code


def test_invalid_response_shapes() -> None:
    result = MetNorwayProvider.parse({}, DAY, 1)
    assert result.hourly == []
    assert result.generated_at is None


@respx.mock
async def test_server_error_is_a_provider_error() -> None:
    respx.get(URL).mock(return_value=httpx.Response(503))
    with pytest.raises(ProviderError):
        await provider().forecast(45.4, 25.46, None, DAY, 1)


@pytest.mark.parametrize("contact", [None, "", "   "])
def test_met_without_contact_is_not_configured(contact: str | None) -> None:
    settings = WeatherSettings(provider="met_norway", met_contact=contact)
    with pytest.raises(AppError) as error:
        get_provider(settings)
    assert (error.value.status, error.value.code) == (503, "provider_not_configured")


def test_provider_none_is_not_configured() -> None:
    with pytest.raises(AppError) as error:
        get_provider(WeatherSettings())
    assert (error.value.status, error.value.code) == (503, "provider_not_configured")


def test_provider_selection() -> None:
    assert get_provider(WeatherSettings(provider="open_meteo")).info.id == "open_meteo"
    configured = WeatherSettings(provider="met_norway", met_contact="a@b.ro")
    assert get_provider(configured).info.id == "met_norway"
