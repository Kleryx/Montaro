"""Routing with the `running` profile returns the trail-running estimate, not GraphHopper's time."""

import pytest
import respx
from httpx import AsyncClient
from montaro_geo.running import running_duration_s  # type: ignore[import-untyped,unused-ignore]

from .conftest import COORDS, ROUTE_URL, SEGMENTS, URL, body, gh_answer

pytestmark = pytest.mark.usefixtures("fake_db")


async def test_durata_alergarii_este_estimarea_de_alergare(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body(profile="running"))).json()
    assert data["stats"]["duration_s"] == running_duration_s(sum(SEGMENTS), 280, 30)
    assert data["stats"]["duration_s"] != 5400  # not GraphHopper's time


async def test_etapele_au_si_ele_durata_de_alergare(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        data = (await client.post(URL, json=body(profile="running"))).json()
    first = data["legs"][0]
    assert first["duration_s"] == running_duration_s(sum(SEGMENTS[:2]), 130, 0)


async def test_fara_altitudini_durata_de_alergare_este_null(client: AsyncClient) -> None:
    flat = {"type": "LineString", "coordinates": [c[:2] for c in COORDS]}
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer(points=flat))
        data = (await client.post(URL, json=body(profile="running"))).json()
    assert data["stats"]["duration_s"] is None
