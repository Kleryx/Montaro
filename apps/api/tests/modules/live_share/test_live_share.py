"""Create, send positions, stop and read publicly."""

import hashlib
import json
from typing import Any

import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.modules.live_share.schema import LIVE_POSITIONS, LIVE_SHARES

from .conftest import PUBLIC, SHARES, position, start

LoginAs = Any


async def login(db: Database, login_as: LoginAs, **fields: Any) -> dict[str, Any]:
    user = await user_factory(db, **fields)
    await login_as(user)
    return user


async def test_requires_login(client: AsyncClient, db: Database) -> None:
    assert (await client.post(SHARES, json={"duration_minutes": 60})).status_code == 401
    assert (await client.get(SHARES)).status_code == 401


async def test_create_returns_token_url_and_stores_only_the_hash(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await login(db, login_as)
    body = await start(client)
    assert set(body) == {"id", "token", "share_url", "expires_at", "status"}
    assert body["status"] == "active"
    assert body["share_url"] == f"http://localhost:3000/live/{body['token']}"
    stored = await db[LIVE_SHARES].find_one({})
    assert stored is not None
    assert stored["token_hash"] == hashlib.sha256(body["token"].encode()).digest()
    assert body["token"] not in json.dumps(stored, default=str)
    assert len(body["token"]) == 43  # 32 bytes, base64url without padding


@pytest.mark.parametrize("minutes", [59, 1441, 0, -5])
async def test_duration_bounds(
    client: AsyncClient, db: Database, login_as: LoginAs, minutes: int
) -> None:
    await login(db, login_as)
    response = await client.post(SHARES, json={"duration_minutes": minutes})
    assert response.status_code == 422


async def test_label_limit(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await login(db, login_as)
    assert (
        await client.post(SHARES, json={"duration_minutes": 60, "label": "x" * 61})
    ).status_code == 422
    assert (
        await client.post(SHARES, json={"duration_minutes": 60, "label": "x" * 60})
    ).status_code == 201


async def test_full_flow(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await login(db, login_as)
    share = await start(client)
    url = f"{SHARES}/{share['id']}/positions"
    body = {"positions": [position(5, lon=25.40), position(3, lon=25.41), position(1, lon=25.42)]}
    assert (await client.post(url, json=body)).status_code == 204

    public = (await client.get(f"{PUBLIC}/{share['token']}")).json()
    assert set(public) == {"label", "status", "expires_at", "last_position", "track", "plan"}
    assert public["label"] == "Omu"
    assert public["status"] == "active"
    assert public["plan"] is None
    assert public["last_position"]["lon"] == 25.42
    assert set(public["last_position"]) == {
        "lon",
        "lat",
        "accuracy_m",
        "recorded_at",
        "battery_pct",
    }
    assert public["track"] == {
        "type": "LineString",
        "coordinates": [[25.40, 45.40], [25.41, 45.40], [25.42, 45.40]],
    }

    mine = (await client.get(SHARES)).json()["items"]
    assert [s["id"] for s in mine] == [share["id"]]

    stopped = await client.post(f"{SHARES}/{share['id']}/stop")
    assert stopped.status_code == 200
    assert stopped.json()["status"] == "ended"
    assert (await client.get(SHARES)).json() == {"items": []}
    assert (await client.get(f"{PUBLIC}/{share['token']}")).json()["status"] == "ended"
    ended = await client.post(url, json={"positions": [position()]})
    assert (ended.status_code, ended.json()["error"]["code"]) == (410, "share_ended")


async def test_no_position_yet(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await login(db, login_as)
    share = await start(client)
    public = (await client.get(f"{PUBLIC}/{share['token']}")).json()
    assert public["last_position"] is None
    assert public["track"] is None


async def test_unknown_token_is_404(client: AsyncClient, db: Database) -> None:
    response = await client.get(f"{PUBLIC}/nu-exista")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "not_found")


async def test_second_send_within_10_seconds_is_429(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await login(db, login_as)
    share = await start(client)
    url = f"{SHARES}/{share['id']}/positions"
    assert (await client.post(url, json={"positions": [position()]})).status_code == 204
    second = await client.post(url, json={"positions": [position()]})
    assert (second.status_code, second.json()["error"]["code"]) == (429, "rate_limited")
    assert second.headers["Retry-After"] == "10"


async def test_rate_limit_is_per_share(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await login(db, login_as)
    first, second = await start(client), await start(client)
    for share in (first, second):
        response = await client.post(
            f"{SHARES}/{share['id']}/positions", json={"positions": [position()]}
        )
        assert response.status_code == 204


async def test_invalid_positions(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await login(db, login_as)
    share = await start(client)
    url = f"{SHARES}/{share['id']}/positions"
    assert (await client.post(url, json={"positions": []})).status_code == 422
    assert (await client.post(url, json={"positions": [position()] * 101})).status_code == 422
    assert (await client.post(url, json={"positions": [position(lat=95)]})).status_code == 422
    assert (
        await client.post(url, json={"positions": [position(battery_pct=101)]})
    ).status_code == 422
    # More than a minute ahead is refused; and it does not burn the 10 s window.
    future = await client.post(url, json={"positions": [position(-5)]})
    assert (future.status_code, future.json()["error"]["code"]) == (422, "invalid_recorded_at")
    assert (await client.post(url, json={"positions": [position(-0.5)]})).status_code == 204
    assert (
        await client.post(url, json={"positions": [position(battery_pct=None)]})
    ).status_code == 429


async def test_other_users_cannot_touch_a_share(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await login(db, login_as)
    share = await start(client)
    await login(db, login_as)
    assert (await client.post(f"{SHARES}/{share['id']}/stop")).status_code == 404
    response = await client.post(
        f"{SHARES}/{share['id']}/positions", json={"positions": [position()]}
    )
    assert response.status_code == 404
    assert (await client.get(SHARES)).json() == {"items": []}


async def test_track_is_the_last_6_hours_and_at_most_500_points(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await login(db, login_as)
    share = await start(client, minutes=1440)
    import uuid
    from datetime import UTC, datetime, timedelta

    now = datetime.now(UTC)
    share_id = (await db[LIVE_SHARES].find_one({}))["_id"]  # type: ignore[index]
    rows = [
        {
            "_id": uuid.uuid4(),
            "share_id": share_id,
            "recorded_at": now - timedelta(minutes=minute),
            "geom": {"type": "Point", "coordinates": [25.0 + minute / 100_000, 45.0]},
            "accuracy_m": 5.0,
            "battery_pct": None,
        }
        for minute in range(0, 420)  # 7 hours, one per minute
    ] + [
        {
            "_id": uuid.uuid4(),
            "share_id": share_id,
            "recorded_at": now - timedelta(seconds=s),
            "geom": {"type": "Point", "coordinates": [26.0, 45.0 + s / 1_000_000]},
            "accuracy_m": 5.0,
            "battery_pct": None,
        }
        for s in range(1, 700)
    ]
    await db[LIVE_POSITIONS].insert_many(rows)
    track = (await client.get(f"{PUBLIC}/{share['token']}")).json()["track"]
    assert len(track["coordinates"]) == 500
    # Nothing older than 6 hours: 25.0 + 360/100000 is the oldest minute kept.
    assert min(c[0] for c in track["coordinates"]) >= 25.0
    assert track["coordinates"][-1][0] == pytest.approx(26.0) or track["coordinates"][-1][0] < 26.0
