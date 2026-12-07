"""With 10,000 generated trails, a list request with `bbox` answers in under 300 ms (p95)."""

import random
import statistics
import time

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database

TRAILS = 10_000
REQUESTS = 40
P95_LIMIT_S = 0.3

# The Romanian Carpathians, roughly.
WEST, EAST, SOUTH, NORTH = 22.0, 27.0, 45.0, 47.5


@pytest.mark.slow
async def test_lista_cu_bbox_sub_300_ms(client: AsyncClient, db: Database) -> None:
    rng = random.Random(7)  # noqa: S311 - deterministic test data
    docs = []
    for i in range(TRAILS):
        lon = rng.uniform(WEST, EAST)
        lat = rng.uniform(SOUTH, NORTH)
        docs.append(
            m.new_document(
                m.TRAILS,
                slug=f"perf-{i}",
                osm_id=i + 1,
                name=f"Traseu {i}",
                geom={
                    "type": "MultiLineString",
                    "coordinates": [[[lon, lat], [lon + 0.02, lat + 0.01], [lon + 0.03, lat]]],
                },
                start_point={"type": "Point", "coordinates": [lon, lat]},
                length_m=rng.randrange(500, 30_000),
                ascent_m=rng.choice([None, rng.randrange(0, 2000)]),
                effort=rng.choice([None, 1, 2, 3, 4]),
                marking=rng.choice(
                    [None, {"shape": "stripe", "color": "red"}, {"shape": "dot", "color": "blue"}]
                ),
                status=rng.choices(["active", "retired"], weights=[95, 5])[0],
            )
        )
    await db[m.TRAILS].insert_many(docs)

    # Warm-up: the first request pays for connections and index loading.
    await client.get("/api/v1/trails", params={"bbox": "24.0,45.0,26.0,47.0"})
    timings = []
    for _ in range(REQUESTS):
        west = rng.uniform(WEST, EAST - 2)
        south = rng.uniform(SOUTH, NORTH - 2)
        params = {"bbox": f"{west},{south},{west + 2},{south + 2}", "limit": "20"}
        started = time.perf_counter()
        response = await client.get("/api/v1/trails", params=params)
        timings.append(time.perf_counter() - started)
        assert response.status_code == 200
        assert response.json()["total_estimate"] > 0
    p95 = statistics.quantiles(timings, n=20)[18]
    assert p95 < P95_LIMIT_S, f"p95 = {p95 * 1000:.0f} ms"
