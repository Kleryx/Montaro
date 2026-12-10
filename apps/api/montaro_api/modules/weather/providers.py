"""Weather providers: Open-Meteo and MET Norway, normalised to `Forecast`.

Nothing is invented: a value a provider does not give stays `None`, and values are never
interpolated between providers.
"""

import asyncio
import re
from datetime import UTC, date, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any, Protocol
from zoneinfo import ZoneInfo

import httpx
from montaro_geo.sun import sun_times  # type: ignore[import-untyped,unused-ignore]

from montaro_api.core.errors import AppError
from pydantic import BaseModel

from montaro_api.modules.weather.models import Daily, Forecast, Hourly, ProviderInfo
from montaro_api.modules.weather.settings import WeatherSettings

RO_TZ = ZoneInfo("Europe/Bucharest")
TIMEOUT = httpx.Timeout(10.0)

OPEN_METEO_INFO = ProviderInfo(
    id="open_meteo",
    name="Open-Meteo",
    attribution=(
        "Weather data by Open-Meteo.com (CC BY 4.0), based on ECMWF IFS "
        "(European Centre for Medium-Range Weather Forecasts) and DWD ICON-EU (Deutscher Wetterdienst) data"
    ),
    url="https://open-meteo.com",
)
MET_INFO = ProviderInfo(
    id="met_norway",
    name="MET Norway",
    attribution="Weather forecast from MET Norway (CC BY 4.0)",
    url="https://api.met.no",
)

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_COMMERCIAL_URL = "https://customer-api.open-meteo.com/v1/forecast"
MET_URL = "https://api.met.no/weatherapi/locationforecast/2.0/complete"

OPEN_METEO_HOURLY = (
    "temperature_2m,apparent_temperature,precipitation,precipitation_probability,"
    "wind_speed_10m,wind_gusts_10m,weather_code,cape,snow_depth,freezing_level_height,is_day"
)
OPEN_METEO_DAILY = (
    "temperature_2m_min,temperature_2m_max,precipitation_sum,wind_gusts_10m_max,sunrise,sunset"
)

MET_SYMBOLS = {
    "clearsky": 0,
    "fair": 1,
    "partlycloudy": 2,
    "cloudy": 3,
    "fog": 45,
    "lightrain": 61,
    "rain": 63,
    "heavyrain": 65,
    "lightrainshowers": 80,
    "rainshowers": 81,
    "heavyrainshowers": 82,
    "lightsnow": 71,
    "snow": 73,
    "heavysnow": 75,
    "snowshowers": 85,
}


class ProviderError(Exception):
    """The provider failed (network, 5xx, bad response)."""


class ProviderQuotaError(ProviderError):
    """The provider refused for rate or quota reasons (HTTP 429)."""


class NotModifiedError(Exception):
    """MET Norway answered 304: the cached forecast is still current."""

    def __init__(self, expires_at: datetime | None) -> None:
        self.expires_at = expires_at


class WeatherProvider(Protocol):
    info: ProviderInfo

    async def forecast(
        self,
        lat: float,
        lon: float,
        ele_m: float | None,
        start_date: date,
        days: int,
        *,
        if_modified_since: str | None = None,
    ) -> Forecast: ...


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value)


def _round(value: float | None, digits: int = 1) -> float | None:
    return None if value is None else round(value, digits)


def _int(value: Any) -> int | None:
    number = _number(value)
    return None if number is None else int(number)


def _local(value: str) -> datetime:
    """An Open-Meteo local time (`2026-12-08T06:00`, Europe/Bucharest) with its offset."""
    return datetime.fromisoformat(value).replace(tzinfo=RO_TZ)


def _column(block: dict[str, Any], name: str, size: int) -> list[Any]:
    values = block.get(name)
    return values if isinstance(values, list) and len(values) == size else [None] * size


class OpenMeteoProvider:
    info = OPEN_METEO_INFO

    def __init__(self, settings: WeatherSettings, client: httpx.AsyncClient | None = None) -> None:
        self.settings = settings
        self.client = client

    async def forecast(
        self,
        lat: float,
        lon: float,
        ele_m: float | None,
        start_date: date,
        days: int,
        *,
        if_modified_since: str | None = None,
    ) -> Forecast:
        params: dict[str, str] = {
            "latitude": f"{lat:.4f}",
            "longitude": f"{lon:.4f}",
            "timezone": "Europe/Bucharest",
            "wind_speed_unit": "kmh",
            "hourly": OPEN_METEO_HOURLY,
            "daily": OPEN_METEO_DAILY,
            "start_date": start_date.isoformat(),
            "end_date": (start_date + timedelta(days=days - 1)).isoformat(),
        }
        if ele_m is not None:
            params["elevation"] = f"{ele_m:.0f}"
        key = self.settings.open_meteo_api_key
        own = (self.settings.open_meteo_url or "").strip()
        url = OPEN_METEO_URL
        if own:
            # Our own Open-Meteo instance (ADR 0003): same API, no key, no usage limits.
            url = own.rstrip("/") + "/v1/forecast"
        elif key:
            url = OPEN_METEO_COMMERCIAL_URL
            params["apikey"] = key
        payload = await _get_json(self.client, url, params, {})
        return self.parse(payload, start_date)

    @staticmethod
    def parse(payload: dict[str, Any], start_date: date) -> Forecast:
        hourly_block = payload.get("hourly") or {}
        times = hourly_block.get("time") or []
        n = len(times)
        col = {
            name: _column(hourly_block, name, n)
            for name in (
                "temperature_2m", "apparent_temperature", "precipitation",
                "precipitation_probability", "wind_speed_10m", "wind_gusts_10m", "weather_code",
                "cape", "snow_depth", "freezing_level_height", "is_day",
            )
        }  # fmt: skip
        hourly: list[Hourly] = []
        freezing: float | None = None
        freezing_by_day: dict[date, float] = {}
        for i, text in enumerate(times):
            moment = _local(text)
            snow_m = _number(col["snow_depth"][i])
            is_day = col["is_day"][i]
            hourly.append(
                Hourly(
                    time=moment,
                    temperature_c=_number(col["temperature_2m"][i]),
                    apparent_temperature_c=_number(col["apparent_temperature"][i]),
                    precipitation_mm=_number(col["precipitation"][i]),
                    precipitation_probability_pct=_number(col["precipitation_probability"][i]),
                    wind_speed_kmh=_number(col["wind_speed_10m"][i]),
                    wind_gusts_kmh=_number(col["wind_gusts_10m"][i]),
                    weather_code=_int(col["weather_code"][i]),
                    cape_jkg=_number(col["cape"][i]),
                    # Open-Meteo gives snow depth in metres.
                    snow_depth_cm=_round(None if snow_m is None else snow_m * 100),
                    is_day=None if is_day is None else bool(is_day),
                )
            )
            level = _number(col["freezing_level_height"][i])
            if level is not None:
                current = freezing_by_day.get(moment.date())
                freezing_by_day[moment.date()] = level if current is None else min(current, level)
            if moment.date() == start_date and moment.hour == 12:
                freezing = level

        daily_block = payload.get("daily") or {}
        dates = daily_block.get("time") or []
        d = len(dates)
        dc = {
            name: _column(daily_block, name, d)
            for name in (
                "temperature_2m_min", "temperature_2m_max", "precipitation_sum",
                "wind_gusts_10m_max", "sunrise", "sunset",
            )
        }  # fmt: skip
        daily = [
            Daily(
                date=date.fromisoformat(day),
                temperature_min_c=_number(dc["temperature_2m_min"][i]),
                temperature_max_c=_number(dc["temperature_2m_max"][i]),
                precipitation_sum_mm=_number(dc["precipitation_sum"][i]),
                wind_gusts_max_kmh=_number(dc["wind_gusts_10m_max"][i]),
                freezing_level_min_m=freezing_by_day.get(date.fromisoformat(day)),
                sunrise=_local(dc["sunrise"][i]) if isinstance(dc["sunrise"][i], str) else None,
                sunset=_local(dc["sunset"][i]) if isinstance(dc["sunset"][i], str) else None,
            )
            for i, day in enumerate(dates)
        ]
        # The response has no model run time, so `generated_at` stays unknown.
        return Forecast(
            provider=OPEN_METEO_INFO,
            generated_at=None,
            hourly=hourly,
            daily=daily,
            freezing_level_m=freezing,
        )


def met_symbol_to_wmo(symbol: str | None) -> int | None:
    if not symbol:
        return None
    base = re.sub(r"_(day|night|polartwilight)$", "", symbol)
    if "thunder" in base:
        return 95
    return MET_SYMBOLS.get(base)


def _met_is_day(symbol: str | None) -> bool | None:
    if not symbol:
        return None
    if symbol.endswith("_day"):
        return True
    if symbol.endswith("_night"):
        return False
    return None  # `_polartwilight` or no suffix: not a clear day or night


def _kmh(value: Any) -> float | None:
    number = _number(value)
    return None if number is None else round(number * 3.6, 1)


class MetNorwayProvider:
    info = MET_INFO

    def __init__(self, settings: WeatherSettings, client: httpx.AsyncClient | None = None) -> None:
        self.settings = settings
        self.client = client

    @property
    def user_agent(self) -> str:
        return f"Montaro/1.0 {self.settings.met_contact}"

    async def forecast(
        self,
        lat: float,
        lon: float,
        ele_m: float | None,
        start_date: date,
        days: int,
        *,
        if_modified_since: str | None = None,
    ) -> Forecast:
        params = {"lat": f"{lat:.4f}", "lon": f"{lon:.4f}"}
        if ele_m is not None:
            params["altitude"] = f"{ele_m:.0f}"
        headers = {"User-Agent": self.user_agent}
        if if_modified_since:
            headers["If-Modified-Since"] = if_modified_since
        response = await _get(self.client, MET_URL, params, headers)
        expires = _http_date(response.headers.get("Expires"))
        if response.status_code == 304:
            raise NotModifiedError(expires)
        payload = _json(response)
        forecast = self.parse(payload, start_date, days, lat=lat, lon=lon)
        forecast.expires_at = expires
        forecast.last_modified = response.headers.get("Last-Modified")
        return forecast

    @staticmethod
    def parse(
        payload: dict[str, Any],
        start_date: date,
        days: int,
        *,
        lat: float | None = None,
        lon: float | None = None,
    ) -> Forecast:
        """Hourly rows for the next ~2.5 days, then one row every 6 hours (MET Norway's steps).

        A 6-hour row carries the precipitation, symbol and temperature range of its 6 hours
        (`next_6_hours`), so the far days keep their rain and conditions. MET Norway has no
        gusts, precipitation probability or freezing level for Romania: those stay `None`.
        """
        properties = payload.get("properties") or {}
        updated = (properties.get("meta") or {}).get("updated_at")
        end = start_date + timedelta(days=days)
        hourly: list[Hourly] = []
        ranges: dict[date, list[float]] = {}
        for entry in properties.get("timeseries") or []:
            moment = datetime.fromisoformat(str(entry["time"]).replace("Z", "+00:00")).astimezone(
                RO_TZ
            )
            if not (start_date <= moment.date() < end):
                continue
            data = entry.get("data") or {}
            instant = (data.get("instant") or {}).get("details") or {}
            one = data.get("next_1_hours")
            six = data.get("next_6_hours")
            block = one or six or {}
            details = block.get("details") or {}
            symbol = (block.get("summary") or {}).get("symbol_code")
            if not one and six:
                six_details = six.get("details") or {}
                for key in ("air_temperature_min", "air_temperature_max"):
                    value = _number(six_details.get(key))
                    if value is not None:
                        ranges.setdefault(moment.date(), []).append(value)
            hourly.append(
                Hourly(
                    time=moment,
                    temperature_c=_number(instant.get("air_temperature")),
                    apparent_temperature_c=_number(instant.get("apparent_air_temperature")),
                    precipitation_mm=_number(details.get("precipitation_amount")),
                    precipitation_probability_pct=_number(
                        details.get("probability_of_precipitation")
                    ),
                    wind_speed_kmh=_kmh(instant.get("wind_speed")),
                    wind_gusts_kmh=_kmh(instant.get("wind_speed_of_gust")),
                    weather_code=met_symbol_to_wmo(symbol),
                    is_day=_met_is_day(symbol),
                )
            )
        by_day: dict[date, list[Hourly]] = {}
        for row in hourly:
            by_day.setdefault(row.time.date(), []).append(row)
        daily = []
        for day, rows in sorted(by_day.items()):
            summary = _aggregate(day, rows, ranges.get(day, []))
            if lat is not None and lon is not None:
                sun = sun_times(day, lat, lon)
                summary.sunrise = _local_dt(sun.sunrise)
                summary.sunset = _local_dt(sun.sunset)
            daily.append(summary)
        return Forecast(
            provider=MET_INFO,
            generated_at=datetime.fromisoformat(updated.replace("Z", "+00:00"))
            if updated
            else None,
            hourly=hourly,
            daily=daily,
            freezing_level_m=None,
        )


def _local_dt(value: datetime | None) -> datetime | None:
    return None if value is None else value.astimezone(RO_TZ)


def _aggregate(day: date, rows: list[Hourly], extra_temps: list[float] | None = None) -> Daily:
    """Daily values computed from the rows: MET Norway has no daily block. `extra_temps` are the
    6-hour minima and maxima, so a far day is not reduced to its four instant readings."""
    temps = [r.temperature_c for r in rows if r.temperature_c is not None] + (extra_temps or [])
    rain = [r.precipitation_mm for r in rows if r.precipitation_mm is not None]
    gusts = [r.wind_gusts_kmh for r in rows if r.wind_gusts_kmh is not None]
    return Daily(
        date=day,
        temperature_min_c=min(temps) if temps else None,
        temperature_max_c=max(temps) if temps else None,
        precipitation_sum_mm=_round(sum(rain)) if rain else None,
        wind_gusts_max_kmh=max(gusts) if gusts else None,
    )


def _http_date(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


async def _get(
    client: httpx.AsyncClient | None, url: str, params: dict[str, str], headers: dict[str, str]
) -> httpx.Response:
    try:
        if client is not None:
            response = await client.get(url, params=params, headers=headers)
        else:
            async with httpx.AsyncClient(timeout=TIMEOUT) as own:
                response = await own.get(url, params=params, headers=headers)
    except httpx.HTTPError as exc:
        raise ProviderError(f"request failed: {exc.__class__.__name__}") from exc
    if response.status_code == 429:
        raise ProviderQuotaError("provider rate limit")
    if response.status_code != 304 and response.status_code >= 400:
        raise ProviderError(f"provider answered {response.status_code}")
    return response


def _json(response: httpx.Response) -> dict[str, Any]:
    try:
        payload = response.json()
    except ValueError as exc:
        raise ProviderError("provider sent invalid JSON") from exc
    if not isinstance(payload, dict):
        raise ProviderError("provider sent an unexpected response")
    return payload


async def _get_json(
    client: httpx.AsyncClient | None, url: str, params: dict[str, str], headers: dict[str, str]
) -> dict[str, Any]:
    return _json(await _get(client, url, params, headers))


class CombinedProvider:
    """A main provider, with each value it lacks taken from a second one.

    Value by value: an hour or a day keeps the main provider's value when it has one and takes the
    other's only where the main one is `None`. Nothing is averaged or estimated. When one provider
    fails the other one alone answers; when both fail, the main provider's error is raised.
    """

    def __init__(self, main: WeatherProvider, fill: WeatherProvider) -> None:
        self.main = main
        self.fill = fill
        self.info = ProviderInfo(
            id=f"{main.info.id}+{fill.info.id}",
            name=f"{main.info.name} + {fill.info.name}",
            attribution=f"{main.info.attribution}; {fill.info.attribution}",
            url=main.info.url,
            sources=[main.info, fill.info],
        )

    async def forecast(
        self,
        lat: float,
        lon: float,
        ele_m: float | None,
        start_date: date,
        days: int,
        *,
        if_modified_since: str | None = None,
    ) -> Forecast:
        # No conditional request: a 304 from one provider says nothing about the other.
        main, fill = await asyncio.gather(
            self.main.forecast(lat, lon, ele_m, start_date, days),
            self.fill.forecast(lat, lon, ele_m, start_date, days),
            return_exceptions=True,
        )
        if isinstance(main, BaseException) and isinstance(fill, BaseException):
            raise main
        if isinstance(main, BaseException):
            assert isinstance(fill, Forecast)
            return fill.model_copy(update={"provider": self._info_of([fill.provider])})
        if isinstance(fill, BaseException):
            return main.model_copy(update={"provider": self._info_of([main.provider])})
        return merge_forecasts(main, fill, self._info_of([main.provider, fill.provider]))

    def _info_of(self, used: list[ProviderInfo]) -> ProviderInfo:
        """The combined info when both answered, else the info of the one that did."""
        if len(used) == 1:
            return used[0]
        return self.info


def _fill(main: BaseModel, extra: BaseModel | None) -> BaseModel:
    if extra is None:
        return main
    updates = {
        name: getattr(extra, name)
        for name in type(main).model_fields
        if getattr(main, name) is None and getattr(extra, name, None) is not None
    }
    return main.model_copy(update=updates) if updates else main


def merge_forecasts(main: Forecast, fill: Forecast, info: ProviderInfo) -> Forecast:
    """`main` with its missing values taken from `fill`, matched by hour and by day."""
    fill_hours = {row.time.astimezone(UTC): row for row in fill.hourly}
    fill_days = {row.date: row for row in fill.daily}
    hourly = [_fill(row, fill_hours.get(row.time.astimezone(UTC))) for row in main.hourly]
    daily = [_fill(row, fill_days.get(row.date)) for row in main.daily]
    return main.model_copy(
        update={
            "provider": info,
            "hourly": hourly,
            "daily": daily,
            "freezing_level_m": main.freezing_level_m
            if main.freezing_level_m is not None
            else fill.freezing_level_m,
            "generated_at": main.generated_at or fill.generated_at,
            # The fill provider has no cache validators: keep none for the combination.
            "last_modified": None,
        }
    )


def _single_provider(settings: WeatherSettings) -> WeatherProvider | None:
    if settings.provider == "open_meteo":
        return OpenMeteoProvider(settings)
    if settings.provider == "met_norway" and settings.met_contact and settings.met_contact.strip():
        return MetNorwayProvider(settings)
    return None


def get_provider(settings: WeatherSettings) -> WeatherProvider:
    """The configured provider, or `503 provider_not_configured`."""
    main = _single_provider(settings)
    if main is not None and settings.fill_from == "open_meteo" and settings.provider != "open_meteo":
        return CombinedProvider(main, OpenMeteoProvider(settings))
    if main is not None:
        return main
    raise AppError("provider_not_configured", 503, "No weather provider is configured.")
