"""POST /api/v1/routing/loop with GraphHopper simulated by respx."""

import json
from typing import Any

import httpx
import pytest
import respx
from httpx import AsyncClient

from .conftest import ROUTE_URL, URL, body, gh_loop, length_of, loop_coords


def error(response: httpx.Response) -> dict[str, Any]:
    result: dict[str, Any] = response.json()["error"]
    return result


def target_scale(target_m: float) -> float:
    """The scale whose loop is about `target_m` long."""
    return target_m / length_of(loop_coords(1.0))


async def test_alege_bucla_cu_abaterea_minima_din_trei_incercari(client: AsyncClient) -> None:
    target = 5000
    base = target_scale(target)
    # Seeds 0, 1, 2 give loops 20% too long, 5% too short, 12% too long.
    answers = [gh_loop(base * 1.2), gh_loop(base * 0.95), gh_loop(base * 1.12)]
    with respx.mock:
        route = respx.post(ROUTE_URL).mock(
            side_effect=[httpx.Response(200, json=answer) for answer in answers]
        )
        response = await client.post(URL, json=body(target_length_m=target))
    assert response.status_code == 200
    data = response.json()
    assert route.call_count == 3
    seeds = [json.loads(call.request.content)["round_trip.seed"] for call in route.calls]
    assert seeds == [0, 1, 2]
    chosen = answers[1]["paths"][0]["points"]["coordinates"]
    assert data["geometry"]["coordinates"] == chosen
    assert data["loop_length_deviation_pct"] == pytest.approx(5.0, abs=0.2)
    assert data["stats"]["length_m"] == round(length_of(chosen))
    assert data["attribution"] == ["© OpenStreetMap contributors", "GraphHopper"]
    assert len(data["legs"]) == 1


async def test_cerere_round_trip_catre_graphhopper(client: AsyncClient) -> None:
    with respx.mock:
        route = respx.post(ROUTE_URL).respond(json=gh_loop(target_scale(5000)))
        await client.post(URL, json=body(seed=7, profile="running"))
    sent = json.loads(route.calls[0].request.content)
    assert sent["algorithm"] == "round_trip"
    assert sent["round_trip.distance"] == 5000
    assert sent["profile"] == "run"
    assert [call_seed(c) for c in route.calls] == [7, 8, 9]
    assert len(sent["points"]) == 1


def call_seed(call: Any) -> int:
    return int(json.loads(call.request.content)["round_trip.seed"])


async def test_abatere_peste_25_la_suta_este_no_loop_found(client: AsyncClient) -> None:
    too_long = gh_loop(target_scale(5000) * 1.4)
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=too_long)
        response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert error(response)["code"] == "no_loop_found"


async def test_abatere_sub_limita_este_acceptata(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(json=gh_loop(target_scale(5000) * 1.2))
        response = await client.post(URL, json=body())
    assert response.status_code == 200
    assert response.json()["loop_length_deviation_pct"] == pytest.approx(20.0, abs=0.3)


async def test_toate_incercarile_fara_ruta_dau_no_loop_found(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(400, json={"message": "Something odd", "hints": []})
        response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert error(response)["code"] == "no_loop_found"


async def test_o_incercare_esuata_nu_o_opreste_pe_celelalte(client: AsyncClient) -> None:
    good = gh_loop(target_scale(5000))
    with respx.mock:
        respx.post(ROUTE_URL).mock(
            side_effect=[
                httpx.Response(400, json={"message": "no loop"}),
                httpx.Response(200, json=good),
                httpx.Response(400, json={"message": "no loop"}),
            ]
        )
        response = await client.post(URL, json=body())
    assert response.status_code == 200


async def test_punct_de_start_prea_departe(client: AsyncClient) -> None:
    with respx.mock:
        respx.post(ROUTE_URL).respond(
            400, json={"message": "Cannot find point 0: 45.4,25.4", "hints": []}
        )
        response = await client.post(URL, json=body())
    assert response.status_code == 422
    assert error(response)["code"] == "waypoint_not_snappable"
    assert error(response)["details"] == {"index": 0}


@pytest.mark.usefixtures("gh_missing")
async def test_furnizor_neconfigurat(client: AsyncClient) -> None:
    with respx.mock(assert_all_called=False) as mock:
        gh = mock.post(ROUTE_URL).respond(json=gh_loop(1))
        response = await client.post(URL, json=body())
    assert response.status_code == 503
    assert error(response)["code"] == "provider_not_configured"
    assert not gh.called


@pytest.mark.parametrize("failure", ["500", "timeout", "connect"])
async def test_furnizor_indisponibil(client: AsyncClient, failure: str) -> None:
    with respx.mock:
        route = respx.post(ROUTE_URL)
        if failure == "500":
            route.respond(500)
        elif failure == "timeout":
            route.mock(side_effect=httpx.ReadTimeout("slow"))
        else:
            route.mock(side_effect=httpx.ConnectError("down"))
        response = await client.post(URL, json=body())
    assert response.status_code == 503
    assert error(response)["code"] == "routing_unavailable"


@pytest.mark.parametrize(
    "payload",
    [
        body(target_length_m=2999),
        body(target_length_m=40001),
        body(profile="car"),
        body(seed=-1),
        body(start={"lon": 200, "lat": 45}),
        {"target_length_m": 5000},
        {**body(), "extra": 1},
    ],
)
async def test_cerere_invalida(client: AsyncClient, payload: dict[str, Any]) -> None:
    with respx.mock(assert_all_called=False) as mock:
        gh = mock.post(ROUTE_URL).respond(json=gh_loop(1))
        response = await client.post(URL, json=payload)
    assert response.status_code == 422
    assert error(response)["code"] == "validation_error"
    assert not gh.called
