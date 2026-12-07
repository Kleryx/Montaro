"""trails_used against a real MongoDB (2dsphere query); runs only where it is available (CI)."""

import respx
from factories import trail_factory
from httpx import AsyncClient
from montaro_api.core.db import Database

from .conftest import COORDS, ROUTE_URL, URL, body, gh_answer

LINE = {"type": "MultiLineString", "coordinates": [[c[:2] for c in COORDS]]}


async def test_traseul_din_baza_de_date(client: AsyncClient, db: Database) -> None:
    await trail_factory(
        db,
        slug="bucegi-rosu",
        name="Bușteni – Caraiman",
        geom=LINE,
        marking={"shape": "stripe", "color": "red"},
    )
    await trail_factory(db, slug="retras", status="retired", geom=LINE)
    far = {"type": "MultiLineString", "coordinates": [[[26.5, 46.0], [26.51, 46.01]]]}
    await trail_factory(db, slug="departe", geom=far)
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        response = await client.post(URL, json=body())
    assert response.status_code == 200
    used = response.json()["trails_used"]
    assert [t["slug"] for t in used] == ["bucegi-rosu"]
    assert used[0]["marking"] == {"shape": "stripe", "color": "red"}
    assert used[0]["name"] == "Bușteni – Caraiman"
