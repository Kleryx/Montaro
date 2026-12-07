"""search_refresh: new data appears, removed data disappears, re-running is safe."""

import pytest
from factories import poi_factory, trail_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.search.schema import SEARCH_DOCUMENTS
from montaro_api.modules.search.service import search_refresh
from typer.testing import CliRunner

URL = "/api/v1/search"

pytestmark = pytest.mark.usefixtures("db")


async def found(client: AsyncClient, q: str) -> list[str]:
    return [i["name"] for i in (await client.get(URL, params={"q": q})).json()["items"]]


async def test_traseu_nou_apare_dupa_refresh(client: AsyncClient, db: Database) -> None:
    await search_refresh(db)
    await trail_factory(db, name="Sinaia – Piatra Arsă")
    assert await found(client, "piatra arsa") == []
    await search_refresh(db)
    assert await found(client, "piatra arsa") == ["Sinaia – Piatra Arsă"]


async def test_traseu_retras_dispare_dupa_refresh(client: AsyncClient, db: Database) -> None:
    trail = await trail_factory(db, name="Sinaia – Piatra Arsă")
    await search_refresh(db)
    await db[m.TRAILS].update_one({"_id": trail["_id"]}, {"$set": {"status": "retired"}})
    await search_refresh(db)
    assert await found(client, "piatra arsa") == []


async def test_refresh_repetat_nu_dubleaza(db: Database) -> None:
    await trail_factory(db, name="Traseu", ref="BV1", from_name="Brașov", to_name="Postăvarul")
    await poi_factory(db, name="Vârful Omu", tags={"alt_name": "Omul"})
    first = await search_refresh(db)
    second = await search_refresh(db)
    assert first == second == 6
    assert await db[SEARCH_DOCUMENTS].count_documents({}) == 6
    assert len(await db[SEARCH_DOCUMENTS].distinct("generation")) == 1


async def test_poi_fara_nume_nu_e_indexat(db: Database) -> None:
    await poi_factory(db, name=None)
    assert await search_refresh(db) == 0


def test_comanda_cli_exista() -> None:
    from montaro_api.cli import app

    result = CliRunner().invoke(app, ["search", "--help"])
    assert result.exit_code == 0
    assert "refresh" in result.output
