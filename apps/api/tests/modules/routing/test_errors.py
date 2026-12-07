"""Every error of the contract, each produced by its own situation."""

from typing import Any

import httpx
import pytest
import respx
from httpx import AsyncClient

from .conftest import ROUTE_URL, URL, WAYPOINTS, body, gh_answer

pytestmark = pytest.mark.usefixtures("fake_db")


def error(response: httpx.Response) -> dict[str, Any]:
    result: dict[str, Any] = response.json()["error"]
    return result


@pytest.mark.parametrize(
    "payload",
    [
        {"waypoints": WAYPOINTS[:1]},
        {"waypoints": []},
        {"waypoints": [{"lon": 200, "lat": 45}, {"lon": 25, "lat": 45}]},
        {"waypoints": WAYPOINTS, "profile": "car"},
        {"waypoints": WAYPOINTS, "options": {"prefer_marked": "poate"}},
        {},
    ],
)
async def test_cerere_invalida(client: AsyncClient, payload: dict[str, Any]) -> None:
    with respx.mock(assert_all_called=False) as mock:
        gh = mock.post(ROUTE_URL).respond(json=gh_answer())
        response = await client.post(URL, json=payload)
    assert response.status_code == 422
    assert error(response)["code"] == "validation_error"
    assert not gh.called


async def test_prea_multe_puncte(client: AsyncClient) -> None:
    points = [{"lon": 25.45 + i * 0.001, "lat": 45.40} for i in range(51)]
    with respx.mock(assert_all_called=False) as mock:
        gh = mock.post(ROUTE_URL).respond(json=gh_answer())
        response = await client.post(URL, json=body(waypoints=points))
    assert response.status_code == 422
    assert error(response)["code"] == "too_many_waypoints"
    assert not gh.called


async def test_cincizeci_de_puncte_sunt_permise(client: AsyncClient) -> None:
    points = [{"lon": 25.45 + i * 0.001, "lat": 45.40} for i in range(50)]
    coords = [[p["lon"], p["lat"], 1000.0] for p in points]
    snapped = {"type": "LineString", "coordinates": coords}
    with respx.mock:
        respx.post(ROUTE_URL).respond(
            json=gh_answer(
                points={"type": "LineString", "coordinates": coords},
                snapped_waypoints=snapped,
                distance=4900,
                details={},
            )
        )
        response = await client.post(URL, json=body(waypoints=points))
    assert response.status_code == 200
    assert len(response.json()["legs"]) == 49


@pytest.mark.usefixtures("gh_missing")
async def test_furnizor_neconfigurat(client: AsyncClient) -> None:
    response = await client.post(URL, json=body())
    assert response.status_code == 503
    assert error(response)["code"] == "provider_not_configured"


@pytest.mark.parametrize(
    "failure",
    [
        httpx.ReadTimeout("10 s"),
        httpx.ConnectTimeout("10 s"),
        httpx.ConnectError("refuzat"),
        httpx.Response(500),
        httpx.Response(503, text="GraphHopper pornește"),
        httpx.Response(200, text="nu e JSON"),
    ],
)
async def test_furnizor_indisponibil(client: AsyncClient, failure: Any) -> None:
    with respx.mock:
        route = respx.post(ROUTE_URL)
        if isinstance(failure, Exception):
            route.mock(side_effect=failure)
        else:
            route.mock(return_value=failure)
        response = await client.post(URL, json=body())
    assert response.status_code == 503
    assert error(response)["code"] == "routing_unavailable"


async def test_punct_izolat_dupa_graphhopper(client: AsyncClient) -> None:
    answer = {
        "message": "Cannot find point 1: 45.5,25.5",
        "hints": [{"message": "Cannot find point 1: 45.5,25.5", "point_index": 1}],
    }
    with respx.mock:
        respx.post(ROUTE_URL).respond(400, json=answer)
        response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert error(response) | {"message": ""} == {
        "code": "waypoint_not_snappable",
        "message": "",
        "details": {"index": 1},
    }


async def test_punct_izolat_dupa_distanta_de_aliniere(client: AsyncClient) -> None:
    far = {
        "type": "LineString",
        "coordinates": [[25.4570, 45.4040], [25.4610, 45.4100], [25.4555, 45.4300]],  # ~1.1 km
    }
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer(snapped_waypoints=far))
        response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert error(response)["code"] == "waypoint_not_snappable"
    assert error(response)["details"] == {"index": 2}


async def test_punct_la_sub_500_m_este_acceptat(client: AsyncClient) -> None:
    near = {
        "type": "LineString",
        "coordinates": [[25.4570, 45.4040], [25.4610, 45.4100], [25.4555, 45.4240]],  # ~440 m
    }
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer(snapped_waypoints=near))
        response = await client.post(URL, json=body())
    assert response.status_code == 200
    assert 400 < response.json()["waypoints_snapped"][2]["snap_distance_m"] <= 500


async def test_fara_ruta(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(
            400, json={"message": "Connection between locations not found", "hints": [{}]}
        )
        response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert error(response)["code"] == "no_route"


async def test_raspuns_fara_cai_este_fara_ruta(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json={"paths": []})
        response = await client.post(URL, json=body())
    assert error(response)["code"] == "no_route"


async def test_ruta_prea_lunga(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer(distance=300_001))
        response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert error(response)["code"] == "route_too_long"


async def test_ruta_de_exact_300_km_este_permisa(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer(distance=300_000))
        response = await client.post(URL, json=body())
    assert response.status_code == 200


async def test_limita_de_cereri(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_answer())
        for _ in range(60):
            assert (await client.post(URL, json=body())).status_code == 200
        response = await client.post(URL, json=body())
    assert response.status_code == 429
    assert error(response)["code"] == "rate_limited"
    assert 1 <= int(response.headers["Retry-After"]) <= 60
