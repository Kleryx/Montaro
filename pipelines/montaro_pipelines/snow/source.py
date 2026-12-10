"""Copernicus High Resolution Snow & Ice Monitoring (HR-S&I) fractional snow cover: finding and
downloading the products of the Copernicus Data Space Ecosystem (CDSE).

Products are found through the public CDSE STAC catalogue; downloading needs a CDSE account. The
account is an OAuth client (`CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET`) read from the environment, never
from the repository. Without it the pipeline stops with `SnowNotConfiguredError`; it never makes up
a snow map.
"""

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx

from montaro_pipelines.common.http import with_retries

__all__ = [
    "SnowError",
    "SnowNotConfiguredError",
    "SnowProduct",
    "SnowSourceConfig",
    "SourceDataError",
    "download_product",
    "fetch_token",
    "group_by_date",
    "read_config",
    "search_products",
]

DEFAULT_STAC_URL = "https://stac.dataspace.copernicus.eu/v1"
TOKEN_URL = (
    "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
)
DEFAULT_ASSET = "FSC"
SEARCH_DAYS = 10  # how many days back to look for a usable image
MAX_REDIRECTS = 5
CHUNK_BYTES = 1 << 20
# Romania, with a small margin (lon/lat): the products are searched inside this box.
SEARCH_BBOX = (20.0, 43.5, 30.0, 48.4)


class SnowError(Exception):
    exit_code = 1


class SnowNotConfiguredError(SnowError):
    exit_code = 4


class SourceDataError(SnowError):
    exit_code = 3


class NoUsableImageError(SnowError):
    exit_code = 2


@dataclass(frozen=True)
class SnowSourceConfig:
    stac_url: str
    collection: str
    asset: str
    client_id: str
    client_secret: str


@dataclass(frozen=True)
class SnowProduct:
    id: str
    day: date
    acquired: datetime
    href: str


def read_config(env: Mapping[str, str] | None = None) -> SnowSourceConfig:
    """The CDSE settings from the environment; a missing one names itself in the error."""
    env = os.environ if env is None else env
    missing = [
        name
        for name in ("MONTARO_SNOW_COLLECTION", "CDSE_CLIENT_ID", "CDSE_CLIENT_SECRET")
        if not env.get(name)
    ]
    if missing:
        raise SnowNotConfiguredError(
            "stratul de zăpadă nu e configurat: lipsesc " + ", ".join(missing)
        )
    return SnowSourceConfig(
        stac_url=(env.get("MONTARO_SNOW_STAC_URL") or DEFAULT_STAC_URL).rstrip("/"),
        collection=env["MONTARO_SNOW_COLLECTION"],
        asset=env.get("MONTARO_SNOW_ASSET") or DEFAULT_ASSET,
        client_id=env["CDSE_CLIENT_ID"],
        client_secret=env["CDSE_CLIENT_SECRET"],
    )


def _parse_time(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _pick_asset(assets: Mapping[str, Any], wanted: str) -> str | None:
    """The GeoTIFF of an item: the asset named `wanted`, else the only GeoTIFF it has."""
    if isinstance(assets.get(wanted), dict) and assets[wanted].get("href"):
        return str(assets[wanted]["href"])
    tiffs = [
        str(asset["href"])
        for asset in assets.values()
        if isinstance(asset, dict)
        and asset.get("href")
        and re.search(r"\.tiff?($|\?)", str(asset["href"]), re.IGNORECASE)
    ]
    return tiffs[0] if len(tiffs) == 1 else None


def search_products(
    client: httpx.Client, config: SnowSourceConfig, now: datetime | None = None
) -> list[SnowProduct]:
    """Snow cover products over Romania from the last `SEARCH_DAYS` days, newest first."""
    now = (now or datetime.now(UTC)).astimezone(UTC)
    start = now - timedelta(days=SEARCH_DAYS)
    body = {
        "collections": [config.collection],
        "bbox": list(SEARCH_BBOX),
        "datetime": f"{start:%Y-%m-%dT%H:%M:%SZ}/{now:%Y-%m-%dT%H:%M:%SZ}",
        "limit": 200,
    }

    def request() -> httpx.Response:
        response = client.post(f"{config.stac_url}/search", json=body)
        response.raise_for_status()
        return response

    try:
        payload = with_retries(request).json()
    except httpx.HTTPStatusError as exc:
        raise SourceDataError(f"catalogul CDSE a răspuns {exc.response.status_code}") from exc
    products: list[SnowProduct] = []
    for item in payload.get("features", []):
        properties = item.get("properties", {})
        when = properties.get("datetime") or properties.get("start_datetime")
        href = _pick_asset(item.get("assets", {}), config.asset)
        if not when or not href:
            continue
        acquired = _parse_time(when)
        products.append(SnowProduct(str(item["id"]), acquired.date(), acquired, href))
    return sorted(products, key=lambda product: product.acquired, reverse=True)


def group_by_date(products: list[SnowProduct]) -> list[tuple[date, list[SnowProduct]]]:
    """Products grouped by acquisition day, newest day first."""
    days: dict[date, list[SnowProduct]] = {}
    for product in products:
        days.setdefault(product.day, []).append(product)
    return sorted(days.items(), key=lambda pair: pair[0], reverse=True)


def fetch_token(client: httpx.Client, config: SnowSourceConfig) -> str:
    """An access token for the CDSE downloads (OAuth client credentials)."""

    def request() -> httpx.Response:
        response = client.post(
            TOKEN_URL,
            data={
                "grant_type": "client_credentials",
                "client_id": config.client_id,
                "client_secret": config.client_secret,
            },
        )
        response.raise_for_status()
        return response

    try:
        token = with_retries(request).json().get("access_token")
    except httpx.HTTPStatusError as exc:
        raise SnowNotConfiguredError(
            f"contul CDSE a fost refuzat ({exc.response.status_code}): verifică CDSE_CLIENT_ID "
            "și CDSE_CLIENT_SECRET"
        ) from exc
    if not isinstance(token, str) or not token:
        raise SourceDataError("CDSE nu a dat un token de acces")
    return token


def download_product(
    client: httpx.Client, token: str, product: SnowProduct, directory: Path
) -> Path:
    """Downloads one product to `directory`; the token is kept across redirects (CDSE redirects)."""
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{re.sub(r'[^A-Za-z0-9_.-]', '_', product.id)}.tif"
    partial = target.with_name(target.name + ".partial")
    url = product.href
    headers = {"Authorization": f"Bearer {token}"}
    try:
        for _ in range(MAX_REDIRECTS + 1):
            with client.stream("GET", url, headers=headers, follow_redirects=False) as response:
                if response.is_redirect and response.headers.get("location"):
                    url = str(response.url.join(response.headers["location"]))
                    continue
                if response.status_code in (401, 403):
                    raise SnowNotConfiguredError(
                        f"CDSE a refuzat descărcarea ({response.status_code}): contul nu are acces"
                    )
                if response.status_code != 200:
                    raise SourceDataError(
                        f"descărcarea {product.id} a eșuat ({response.status_code})"
                    )
                with partial.open("wb") as handle:
                    for chunk in response.iter_bytes(CHUNK_BYTES):
                        handle.write(chunk)
                break
        else:
            raise SourceDataError(f"prea multe redirecturi la {product.id}")
    except httpx.HTTPError as exc:
        partial.unlink(missing_ok=True)
        raise SourceDataError(f"descărcarea {product.id} a eșuat: {exc}") from exc
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    partial.replace(target)
    return target
