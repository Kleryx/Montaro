"""Integration with a running GraphHopper: only with `MONTARO_GH_URL` set (issue #107)."""

import os

import httpx
import pytest

GH_URL = os.environ.get("MONTARO_GH_URL")


def point(name: str, default: tuple[float, float]) -> tuple[float, float]:
    """`lat,lon` from the environment, else `default`; both must be inside the loaded graph."""
    raw = os.environ.get(name)
    if not raw:
        return default
    lat, lon = (float(part) for part in raw.split(","))
    return lat, lon


# Two points in the Bucegi mountains; GraphHopper snaps them to the nearest path. Override them with
# MONTARO_GH_TEST_FROM / MONTARO_GH_TEST_TO (`lat,lon`) when the loaded extract does not cover them.
FROM_POINT = point("MONTARO_GH_TEST_FROM", (45.4065, 25.4562))
TO_POINT = point("MONTARO_GH_TEST_TO", (45.4222, 25.4521))

pytestmark = [
    pytest.mark.graphhopper,
    pytest.mark.skipif(not GH_URL, reason="MONTARO_GH_URL nu e setat"),
]


def test_ruta_are_altitudini_nenule() -> None:
    assert GH_URL
    body = {
        "profile": "hike",
        "points": [[FROM_POINT[1], FROM_POINT[0]], [TO_POINT[1], TO_POINT[0]]],
        "points_encoded": False,
        "elevation": True,
        "instructions": False,
        "ch.disable": True,
    }
    response = httpx.post(f"{GH_URL.rstrip('/')}/route", json=body, timeout=60)
    assert response.status_code == 200, response.text
    coordinates = response.json()["paths"][0]["points"]["coordinates"]
    assert len(coordinates) >= 2
    assert all(len(c) == 3 for c in coordinates), "punctele rutei nu au altitudine"
    assert any(c[2] != 0 for c in coordinates)
    assert all(c[2] > 0 for c in coordinates)
