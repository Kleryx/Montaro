"""GET /api/v1/map/config with a simulated Martin catalog."""

import json
from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.mapconfig import service
from montaro_api.modules.mapconfig.schema import MAP_DATA_VERSIONS
from montaro_api.modules.mapconfig.service import CATALOG_CACHE_KEY, SOURCES
from montaro_api.modules.mapconfig.settings import get_mapconfig_settings
from pymongo.errors import WriteError

URL = "/api/v1/map/config"
INTERNAL = "http://martin:3000"
PUBLIC = "http://localhost:3001"

Handler = Callable[[httpx.Request], httpx.Response]


class FakeMartin:
    """Answers the catalog request with `handler` and records every request."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.handler: Handler = lambda request: httpx.Response(404)

    def serve(self, handler: Handler) -> None:
        self.handler = handler

    def dispatch(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.handler(request)


@pytest.fixture
def martin(monkeypatch: pytest.MonkeyPatch) -> Iterator[FakeMartin]:
    fake = FakeMartin()

    def fake_client(**kwargs: Any) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(fake.dispatch), **kwargs)

    monkeypatch.setattr(service, "http_client", fake_client)
    monkeypatch.setenv("MONTARO_MAPCONFIG_TILES_PUBLIC_URL", PUBLIC)
    monkeypatch.setenv("MONTARO_MAPCONFIG_MARTIN_INTERNAL_URL", INTERNAL)
    get_mapconfig_settings.cache_clear()
    yield fake
    get_mapconfig_settings.cache_clear()


def catalog(*tiles: str, sprites: tuple[str, ...] = (), fonts: tuple[str, ...] = ()) -> Handler:
    body = {
        "tiles": {name: {"content_type": "application/x-protobuf"} for name in tiles},
        "sprites": {name: {"images": []} for name in sprites},
        "fonts": {name: {"family": name} for name in fonts},
        "styles": {},
    }
    return lambda request: httpx.Response(200, json=body)


async def test_doar_sursele_din_catalog(
    client: AsyncClient, db: Database, martin: FakeMartin
) -> None:
    martin.serve(catalog("basemap", "trails"))
    response = await client.get(URL)
    assert response.status_code == 200
    body = response.json()
    assert body["sources"]["basemap"] == f"{PUBLIC}/basemap"
    assert body["sources"]["trails"] == f"{PUBLIC}/trails"
    assert set(body["sources"]) == set(SOURCES)
    assert [k for k, v in body["sources"].items() if v is not None] == ["basemap", "trails"]
    assert body["tiles_base_url"] == PUBLIC
    assert body["sprite"] is None
    assert body["glyphs"] is None
    assert "© OpenStreetMap contributors" in body["attribution"]
    assert body["max_bounds"] == [19.5, 43.3, 30.5, 48.6]
    assert str(martin.requests[0].url) == f"{INTERNAL}/catalog"


async def test_nu_expune_url_intern(client: AsyncClient, db: Database, martin: FakeMartin) -> None:
    martin.serve(catalog(*SOURCES, sprites=("montaro",), fonts=("Noto Sans Regular",)))
    response = await client.get(URL)
    assert "martin:3000" not in response.text
    body = response.json()
    assert all(url is not None for url in body["sources"].values())
    assert body["sprite"] == f"{PUBLIC}/sprite/montaro"
    assert body["glyphs"] == PUBLIC + "/font/{fontstack}/{range}"


async def test_cache_control(client: AsyncClient, db: Database, martin: FakeMartin) -> None:
    martin.serve(catalog("basemap"))
    response = await client.get(URL)
    assert response.headers["cache-control"] == "max-age=300"


@pytest.mark.parametrize(
    "handler",
    [
        lambda request: httpx.Response(500, text="boom"),
        lambda request: httpx.Response(200, text="not json"),
        lambda request: httpx.Response(200, json=["not", "an", "object"]),
    ],
    ids=["eroare", "fara-json", "json-gresit"],
)
async def test_martin_raspunde_gresit(
    client: AsyncClient, db: Database, martin: FakeMartin, handler: Handler
) -> None:
    martin.serve(handler)
    response = await client.get(URL)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_unavailable"


async def test_martin_indisponibil(
    client: AsyncClient, db: Database, martin: FakeMartin, fake_redis: Any
) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    martin.serve(refuse)
    response = await client.get(URL)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_unavailable"
    assert await fake_redis.get(CATALOG_CACHE_KEY) is None


async def test_catalogul_e_tinut_60_s_in_redis(
    client: AsyncClient, db: Database, martin: FakeMartin, fake_redis: Any
) -> None:
    martin.serve(catalog("basemap"))
    await client.get(URL)
    await client.get(URL)
    assert len(martin.requests) == 1
    ttl = await fake_redis.ttl(CATALOG_CACHE_KEY)
    assert 0 < ttl <= 60
    assert json.loads(await fake_redis.get(CATALOG_CACHE_KEY))["tiles"] == {
        "basemap": {"content_type": "application/x-protobuf"}
    }


async def test_data_version_fara_versiuni(
    client: AsyncClient, db: Database, martin: FakeMartin
) -> None:
    martin.serve(catalog())
    response = await client.get(URL)
    assert response.json()["data_version"] == "0"


async def test_data_version_e_ultima_versiune(
    client: AsyncClient, db: Database, martin: FakeMartin
) -> None:
    martin.serve(catalog())
    for version in (
        datetime(2026, 12, 7, 3, 0, tzinfo=UTC),
        datetime(2026, 12, 1, 3, 0, tzinfo=UTC),
    ):
        await db[MAP_DATA_VERSIONS].insert_one(
            {"_id": version.isoformat(), "version": version, "created_at": datetime.now(UTC)}
        )
    response = await client.get(URL)
    assert response.json()["data_version"] == "2026-12-07T03:00:00Z"


async def test_validatorul_refuza_versiune_fara_data(db: Database) -> None:
    with pytest.raises(WriteError):
        await db[MAP_DATA_VERSIONS].insert_one(
            {"_id": "x", "version": "ieri", "created_at": datetime.now(UTC)}
        )
