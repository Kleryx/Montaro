"""Admin API for import monitoring: runs, their issues and the Markdown report."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from tests.factories import trail_factory, user_factory

IMPORTS = "/api/v1/admin/imports"
START = datetime(2026, 11, 30, 3, 0, tzinfo=UTC)


async def admin(db: Database, login_as: Any) -> None:
    await login_as(await user_factory(db, email="admin@exemplu.ro"), roles=["admin"])


async def run(db: Database, **fields: Any) -> Document:
    values: dict[str, Any] = {"kind": "osm", "started_at": START}
    doc = m.new_document(m.IMPORT_RUNS, **{**values, **fields})
    await db[m.IMPORT_RUNS].insert_one(doc)
    return doc


async def issue(db: Database, run_id: uuid.UUID, severity: str, code: str, **fields: Any) -> None:
    doc = m.new_document(m.IMPORT_ISSUES, run_id=run_id, severity=severity, code=code, **fields)
    await db[m.IMPORT_ISSUES].insert_one(doc)


async def test_only_admin_can_see_imports(client: AsyncClient, db: Database, login_as: Any) -> None:
    done = await run(db)
    paths = [
        IMPORTS,
        f"{IMPORTS}/{done['_id']}",
        f"{IMPORTS}/{done['_id']}/issues",
        f"{IMPORTS}/{done['_id']}/report",
    ]
    for path in paths:
        assert (await client.get(path)).status_code == 401, path
    for roles in ([], ["moderator"], ["editor"], ["park_admin"]):
        await login_as(await user_factory(db), roles=roles or None)
        for path in paths:
            assert (await client.get(path)).status_code == 403, (roles, path)


async def test_runs_are_listed_newest_first_with_main_stats(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await admin(db, login_as)
    old = await run(
        db,
        status="failed",
        started_at=START - timedelta(days=7),
        finished_at=START - timedelta(days=7) + timedelta(minutes=5),
        error="download failed",
    )
    new = await run(
        db,
        status="succeeded",
        finished_at=START + timedelta(hours=1),
        stats={
            "trails_loaded": 812,
            "new_trails": 3,
            "retired": 1,
            "pois_by_category": {"peak": 9},
        },
    )
    await issue(db, new["_id"], "error", "gap")
    await issue(db, new["_id"], "warning", "missing_marking")
    await issue(db, new["_id"], "warning", "missing_marking")

    response = await client.get(IMPORTS)
    assert response.status_code == 200
    body = response.json()
    assert [item["id"] for item in body["items"]] == [str(new["_id"]), str(old["_id"])]
    assert body["next_cursor"] is None
    first, second = body["items"]
    assert first["status"] == "succeeded"
    assert first["main_stats"] == {"trails_loaded": 812, "new_trails": 3, "retired": 1}
    assert first["issue_counts"] == {"info": 0, "warning": 2, "error": 1}
    assert second["status"] == "failed"
    assert second["error"] == "download failed"
    assert second["issue_counts"] == {"info": 0, "warning": 0, "error": 0}


async def test_runs_are_filtered_by_kind_and_paginated(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await admin(db, login_as)
    osm = [await run(db, kind="osm", started_at=START - timedelta(days=7 * i)) for i in range(5)]
    await run(db, kind="dem", started_at=START + timedelta(days=1))

    seen: list[str] = []
    cursor: str | None = None
    while True:
        params = {"kind": "osm", "limit": 2, **({"cursor": cursor} if cursor else {})}
        body = (await client.get(IMPORTS, params=params)).json()
        assert len(body["items"]) <= 2
        assert all(item["kind"] == "osm" for item in body["items"])
        seen += [item["id"] for item in body["items"]]
        cursor = body["next_cursor"]
        if cursor is None:
            break
    assert seen == [str(doc["_id"]) for doc in osm]

    assert (await client.get(IMPORTS, params={"kind": "weather"})).status_code == 422
    assert (await client.get(IMPORTS, params={"cursor": "nu-e-cursor"})).status_code == 422


async def test_run_detail_has_full_stats_and_issue_codes(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await admin(db, login_as)
    stats = {"trails_loaded": 10, "pois_by_category": {"peak": 2}, "trails_skipped": {"no_geom": 1}}
    done = await run(
        db, status="succeeded", stats=stats, source_url="https://exemplu.ro/romania.osm.pbf"
    )
    await issue(db, done["_id"], "info", "unknown_direction")
    await issue(db, done["_id"], "error", "gap")

    response = await client.get(f"{IMPORTS}/{done['_id']}")
    assert response.status_code == 200
    body = response.json()
    assert body["stats"] == stats
    assert body["source_url"] == "https://exemplu.ro/romania.osm.pbf"
    assert body["issue_codes"] == ["gap", "unknown_direction"]
    assert body["issue_counts"] == {"info": 1, "warning": 0, "error": 1}

    missing = await client.get(f"{IMPORTS}/{uuid.uuid4()}")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "not_found"


async def test_issues_are_filtered_and_paginated(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await admin(db, login_as)
    trail = await trail_factory(db, name="Creasta Pietrei Craiului")
    done = await run(db, status="succeeded")
    other = await run(db, status="succeeded", started_at=START - timedelta(days=7))
    await issue(db, done["_id"], "error", "gap", osm_type="r", osm_id=123, trail_id=trail["_id"])
    for i in range(4):
        await issue(db, done["_id"], "warning", "missing_marking", osm_type="r", osm_id=200 + i)
    await issue(db, done["_id"], "warning", "missing_name")
    await issue(db, other["_id"], "warning", "missing_marking")

    path = f"{IMPORTS}/{done['_id']}/issues"
    body = (await client.get(path)).json()
    assert len(body["items"]) == 6
    first = body["items"][0]
    assert first["severity"] == "error"
    assert first["osm_type"] == "r" and first["osm_id"] == 123
    assert first["trail"] == {
        "id": str(trail["_id"]),
        "slug": trail["slug"],
        "name": "Creasta Pietrei Craiului",
    }
    assert body["items"][1]["trail"] is None

    errors = (await client.get(path, params={"severity": "error"})).json()["items"]
    assert [i["code"] for i in errors] == ["gap"]

    pages: list[list[int]] = []
    cursor: str | None = None
    while True:
        params: dict[str, Any] = {"severity": "warning", "code": "missing_marking", "limit": 3}
        if cursor:
            params["cursor"] = cursor
        page = (await client.get(path, params=params)).json()
        pages.append([i["osm_id"] for i in page["items"]])
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert pages == [[200, 201, 202], [203]]

    assert (await client.get(path, params={"severity": "fatal"})).status_code == 422
    missing = await client.get(f"{IMPORTS}/{uuid.uuid4()}/issues")
    assert missing.status_code == 404


async def test_report_is_read_from_s3(
    client: AsyncClient, db: Database, login_as: Any, s3: Any
) -> None:
    await admin(db, login_as)
    done = await run(db, status="succeeded", finished_at=START + timedelta(hours=1))
    key = f"reports/import-2026-11-30-{done['_id']}.md"
    s3.put_object(
        Bucket="montaro-data", Key=key, Body="# Raport import\n\nTotul în regulă.".encode()
    )

    response = await client.get(f"{IMPORTS}/{done['_id']}/report")
    assert response.status_code == 200
    assert response.json() == {
        "run_id": str(done["_id"]),
        "markdown": "# Raport import\n\nTotul în regulă.",
    }


async def test_report_dated_by_the_end_of_a_run_past_midnight(
    client: AsyncClient, db: Database, login_as: Any, s3: Any
) -> None:
    await admin(db, login_as)
    started = datetime(2026, 11, 30, 23, 50, tzinfo=UTC)
    done = await run(db, started_at=started, finished_at=started + timedelta(hours=1))
    key = f"reports/import-2026-12-01-{done['_id']}.md"
    s3.put_object(Bucket="montaro-data", Key=key, Body=b"# Raport")
    response = await client.get(f"{IMPORTS}/{done['_id']}/report")
    assert response.status_code == 200
    assert response.json()["markdown"] == "# Raport"


async def test_missing_report_is_404(
    client: AsyncClient, db: Database, login_as: Any, s3: Any
) -> None:
    await admin(db, login_as)
    done = await run(db, status="failed", finished_at=START)
    response = await client.get(f"{IMPORTS}/{done['_id']}/report")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "report_not_found"

    unknown = await client.get(f"{IMPORTS}/{uuid.uuid4()}/report")
    assert unknown.status_code == 404
    assert unknown.json()["error"]["code"] == "not_found"


async def test_report_without_storage_is_an_explicit_error(
    client: AsyncClient, db: Database, login_as: Any
) -> None:
    await admin(db, login_as)
    done = await run(db, status="succeeded")
    response = await client.get(f"{IMPORTS}/{done['_id']}/report")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"
