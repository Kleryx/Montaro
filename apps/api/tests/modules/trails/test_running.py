"""`duration_running_s` in the trail detail."""

from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core.db import Database

from .conftest import make_trail

URL = "/api/v1/trails"

pytestmark = pytest.mark.usefixtures("db")


async def detail(client: AsyncClient, slug: str) -> Any:
    response = await client.get(f"{URL}/{slug}")
    assert response.status_code == 200, response.text
    return response.json()


async def test_durata_de_alergare_din_lungime_urcare_coborare(
    client: AsyncClient, db: Database
) -> None:
    trail = await make_trail(db, length_m=10_000, ascent_m=500, descent_m=500)
    assert (await detail(client, trail["slug"]))["duration_running_s"] == 7_200


async def test_fara_urcare_cunoscuta_este_null(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, length_m=10_000, ascent_m=None, descent_m=None)
    assert (await detail(client, trail["slug"]))["duration_running_s"] is None


async def test_fara_lungime_este_null(client: AsyncClient, db: Database) -> None:
    trail = await make_trail(db, length_m=None, ascent_m=100, descent_m=100)
    assert (await detail(client, trail["slug"]))["duration_running_s"] is None
