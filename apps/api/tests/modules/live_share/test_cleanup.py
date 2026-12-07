"""The hourly job, with a fake clock; export, delete and the log redaction."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from factories import user_factory
from httpx import AsyncClient
from montaro_api.core.db import Database
from montaro_api.core.logging import redact_path, redact_sensitive
from montaro_api.modules.live_share.delete import delete_user_data
from montaro_api.modules.live_share.export import export_user_data
from montaro_api.modules.live_share.jobs import CRON_JOBS, JOBS
from montaro_api.modules.live_share.schema import LIVE_POSITIONS, LIVE_SHARES
from montaro_api.modules.live_share.service import cleanup, effective_status

NOW = datetime(2026, 7, 14, 12, 0, tzinfo=UTC)


async def make_share(db: Database, user_id: uuid.UUID, **fields: Any) -> dict[str, Any]:
    share = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "token_hash": uuid.uuid4().bytes * 2,
        "label": "",
        "plan_id": None,
        "created_at": NOW - timedelta(days=3),
        "expires_at": NOW + timedelta(hours=2),
        "ended_at": None,
        "status": "active",
        **fields,
    }
    await db[LIVE_SHARES].insert_one(share)
    await db[LIVE_POSITIONS].insert_one(
        {
            "_id": uuid.uuid4(),
            "share_id": share["_id"],
            "recorded_at": NOW - timedelta(days=2),
            "geom": {"type": "Point", "coordinates": [25.0, 45.0]},
            "accuracy_m": 5.0,
            "battery_pct": None,
        }
    )
    return share


async def positions_of(db: Database, share: dict[str, Any]) -> int:
    return await db[LIVE_POSITIONS].count_documents({"share_id": share["_id"]})


async def test_job_expires_and_deletes_old_positions(db: Database) -> None:
    user = await user_factory(db)
    running = await make_share(db, user["_id"])
    timed_out = await make_share(db, user["_id"], expires_at=NOW - timedelta(hours=1))
    timed_out_long_ago = await make_share(db, user["_id"], expires_at=NOW - timedelta(hours=25))
    stopped_recently = await make_share(
        db, user["_id"], status="ended", ended_at=NOW - timedelta(hours=23)
    )
    stopped_long_ago = await make_share(
        db, user["_id"], status="ended", ended_at=NOW - timedelta(hours=25)
    )

    result = await cleanup(db, NOW)
    assert result == {"expired": 2, "positions_deleted": 2}

    status = {s["_id"]: s["status"] async for s in db[LIVE_SHARES].find({})}
    assert status[running["_id"]] == "active"
    assert status[timed_out["_id"]] == "expired"
    assert status[timed_out_long_ago["_id"]] == "expired"
    assert status[stopped_recently["_id"]] == "ended"
    for share in (running, timed_out, stopped_recently):
        assert await positions_of(db, share) == 1
    for share in (timed_out_long_ago, stopped_long_ago):
        assert await positions_of(db, share) == 0
    assert await db[LIVE_SHARES].count_documents({}) == 5  # shares themselves are kept

    # Expiry sets `ended_at` to the moment it ran out, so retention counts from there.
    expired = await db[LIVE_SHARES].find_one({"_id": timed_out["_id"]})
    assert expired is not None
    assert expired["ended_at"] == timed_out["expires_at"]

    # A later run, a day after, removes what was kept, and is idempotent.
    later = NOW + timedelta(hours=25)
    await cleanup(db, later)
    assert await positions_of(db, timed_out) == 0
    assert await positions_of(db, stopped_recently) == 0
    assert await positions_of(db, running) == 1
    assert await cleanup(db, later) == {"expired": 0, "positions_deleted": 0}


def test_job_is_registered_hourly() -> None:
    assert len(JOBS) == 1
    assert len(CRON_JOBS) == 1


def test_a_share_never_looks_active_after_expiry() -> None:
    share = {"status": "active", "ended_at": None, "expires_at": NOW - timedelta(seconds=1)}
    assert effective_status(share, NOW) == "expired"
    assert effective_status({**share, "expires_at": NOW + timedelta(seconds=1)}, NOW) == "active"


async def test_public_page_shows_expired_before_the_job_runs(
    client: AsyncClient, db: Database
) -> None:
    from .conftest import PUBLIC

    user = await user_factory(db)
    share = await make_share(db, user["_id"], expires_at=datetime.now(UTC) - timedelta(minutes=1))
    # The test token is unknown, so look it up through a share with a known hash instead.
    import hashlib

    token = "token-de-test"  # noqa: S105
    await db[LIVE_SHARES].update_one(
        {"_id": share["_id"]}, {"$set": {"token_hash": hashlib.sha256(token.encode()).digest()}}
    )
    assert (await client.get(f"{PUBLIC}/{token}")).json()["status"] == "expired"


async def test_export_has_shares_without_positions_and_delete_removes_everything(
    db: Database,
) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    mine = await make_share(db, user["_id"], label="Omu")
    theirs = await make_share(db, other["_id"])
    exported = await export_user_data(db, user["_id"])
    assert [s["id"] for s in exported["live_shares"]] == [str(mine["_id"])]
    assert "position" not in str(exported).lower()
    assert "token" not in str(exported).lower()

    await delete_user_data(db, user["_id"])
    assert await db[LIVE_SHARES].count_documents({"user_id": user["_id"]}) == 0
    assert await positions_of(db, mine) == 0
    assert await positions_of(db, theirs) == 1


def test_token_is_removed_from_logged_paths() -> None:
    secret = "AbCdEf0123456789_-AbCdEf0123456789_-AbCdE"  # noqa: S105
    assert secret not in redact_path(f"/api/v1/public/live-shares/{secret}")
    assert secret not in redact_path(f"/live/{secret}")
    assert redact_path("/api/v1/live-shares") == "/api/v1/live-shares"
    event = redact_sensitive(None, "info", {"path": f"/api/v1/public/live-shares/{secret}"})
    assert secret not in str(event)
