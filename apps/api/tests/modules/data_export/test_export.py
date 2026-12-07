"""Data export: request, rate limit, archive structure, failures, e-mails, expiry and cleanup."""

import io
import json
import uuid
import zipfile
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from factories import user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.registry import collect_deleters, collect_exporters
from montaro_api.core.storage import storage
from montaro_api.modules.data_export import jobs, service
from montaro_api.modules.data_export.delete import delete_user_data
from montaro_api.modules.data_export.schema import DATA_EXPORTS

from .conftest import (
    Queue,
    broken_export,
    notes_export,
    trails_export,
    traversal_export,
    use_exporters,
)

pytestmark = pytest.mark.usefixtures("db")

EXPORT = "/api/v1/me/export"
EXPORTS = "/api/v1/me/exports"
LoginAs = Any


async def logged_in(db: Database, login_as: LoginAs, **fields: Any) -> Document:
    user = await user_factory(db, **fields)
    await login_as(user)
    return user


async def request(client: AsyncClient) -> uuid.UUID:
    response = await client.post(EXPORT)
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "queued"
    return uuid.UUID(response.json()["export_id"])


def archive_of(s3: Any, key: str) -> zipfile.ZipFile:
    body = s3.get_object(Bucket="montaro-exports", Key=key)["Body"].read()
    return zipfile.ZipFile(io.BytesIO(body))


async def test_requires_login(client: AsyncClient) -> None:
    assert (await client.post(EXPORT)).status_code == 401
    assert (await client.get(EXPORTS)).status_code == 401


async def test_request_queues_the_job(
    client: AsyncClient, db: Database, login_as: LoginAs, queue: Queue
) -> None:
    user = await logged_in(db, login_as)
    export_id = await request(client)
    assert queue.jobs == [("build_data_export", str(export_id))]
    doc = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert doc is not None and doc["user_id"] == user["_id"] and doc["status"] == "queued"
    items = (await client.get(EXPORTS)).json()["items"]
    assert [(i["id"], i["status"], i["download_url"]) for i in items] == [
        (str(export_id), "queued", None)
    ]


async def test_second_export_within_24h_is_rate_limited(
    client: AsyncClient, db: Database, login_as: LoginAs, queue: Queue
) -> None:
    await logged_in(db, login_as)
    await request(client)
    response = await client.post(EXPORT)
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "export_rate_limited"
    assert int(response.headers["Retry-After"]) > 0
    assert len(queue.jobs) == 1


async def test_export_after_24h_is_allowed(
    client: AsyncClient, db: Database, login_as: LoginAs, queue: Queue
) -> None:
    await logged_in(db, login_as)
    first = await request(client)
    await db[DATA_EXPORTS].update_one(
        {"_id": first}, {"$set": {"created_at": m.now() - timedelta(hours=25)}}
    )
    await request(client)
    assert len(queue.jobs) == 2


async def test_limit_is_per_user(
    client: AsyncClient, db: Database, login_as: LoginAs, queue: Queue
) -> None:
    other = await user_factory(db)
    await db[DATA_EXPORTS].insert_one(
        {"_id": uuid.uuid4(), "user_id": other["_id"], "status": "queued", "created_at": m.now()}
    )
    await logged_in(db, login_as)
    await request(client)


async def test_failed_export_does_not_use_up_the_allowance(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await logged_in(db, login_as)
    use_exporters(monkeypatch, broken=broken_export)
    export_id = await request(client)
    assert await service.build_export(db, export_id) == "failed"
    await request(client)


async def test_queue_down_shows_the_error_and_keeps_nothing(
    client: AsyncClient, db: Database, login_as: LoginAs, queue: Queue
) -> None:
    await logged_in(db, login_as)
    queue.fail = True
    response = await client.post(EXPORT)
    assert response.status_code == 503
    assert await db[DATA_EXPORTS].count_documents({}) == 0
    queue.fail = False
    await request(client)  # the allowance was not used up


async def test_archive_structure(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = await logged_in(db, login_as, password_hash="secret-hash", totp_secret="topsecret")  # noqa: S106
    use_exporters(monkeypatch, trails=trails_export, notes=notes_export)
    export_id = await request(client)

    assert await service.build_export(db, export_id) == "ready"

    doc = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert doc is not None and doc["status"] == "ready"
    assert doc["expires_at"] - doc["finished_at"] == timedelta(days=7)
    with archive_of(s3, doc["s3_key"]) as archive:
        assert sorted(archive.namelist()) == [
            "README.txt",
            "notes.json",
            "profile.json",
            "trails.json",
            "trails/route.gpx",
            "trails/sub/a.txt",
        ]
        assert json.loads(archive.read("notes.json")) == {"notes": ["unu", "două"]}
        assert json.loads(archive.read("trails.json")) == {"items": [{"slug": "omu"}]}
        assert archive.read("trails/route.gpx") == b"<gpx/>"
        profile = archive.read("profile.json").decode()
        assert json.loads(profile)["email"] == user["email"]
        assert "secret-hash" not in profile and "topsecret" not in profile
        readme = archive.read("README.txt").decode()
        assert "profile.json" in readme and "Your Montaro data export" in readme


async def test_a_second_run_does_not_rebuild(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await logged_in(db, login_as)
    use_exporters(monkeypatch, notes=notes_export)
    export_id = await request(client)
    assert await service.build_export(db, export_id) == "ready"
    assert await service.build_export(db, export_id) == "skipped"
    assert len(outbox) == 1


async def test_list_has_a_presigned_link_valid_for_seven_days(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await logged_in(db, login_as)
    use_exporters(monkeypatch, notes=notes_export)
    export_id = await request(client)
    await service.build_export(db, export_id)

    (item,) = (await client.get(EXPORTS)).json()["items"]
    assert item["status"] == "ready" and item["expires_at"] is not None
    url = urlparse(item["download_url"])
    query = parse_qs(url.query)
    if "X-Amz-Expires" in query:  # signature v4: lifetime in seconds
        seconds = int(query["X-Amz-Expires"][0])
    else:  # signature v2: absolute epoch time
        seconds = int(query["Expires"][0]) - int(datetime.now(UTC).timestamp())
    assert 7 * 86400 - 60 <= seconds <= 7 * 86400 + 60
    assert "montaro-exports" in item["download_url"]


async def test_expired_export_has_no_link_and_cleanup_deletes_the_file(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await logged_in(db, login_as)
    use_exporters(monkeypatch, notes=notes_export)
    export_id = await request(client)
    await service.build_export(db, export_id)
    doc = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert doc is not None
    await db[DATA_EXPORTS].update_one(
        {"_id": export_id}, {"$set": {"expires_at": m.now() - timedelta(seconds=1)}}
    )

    (item,) = (await client.get(EXPORTS)).json()["items"]  # before the cleanup job
    assert item["status"] == "expired" and item["download_url"] is None

    assert await service.cleanup_expired(db) == 1
    with pytest.raises(s3.exceptions.NoSuchKey):
        s3.get_object(Bucket="montaro-exports", Key=doc["s3_key"])
    after = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert after is not None and after["status"] == "expired" and after["s3_key"] is None
    assert await service.cleanup_expired(db) == 0


async def test_cleanup_keeps_valid_archives(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await logged_in(db, login_as)
    use_exporters(monkeypatch, notes=notes_export)
    export_id = await request(client)
    await service.build_export(db, export_id)
    assert await service.cleanup_expired(db) == 0
    doc = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert doc is not None and doc["status"] == "ready"
    archive_of(s3, doc["s3_key"]).close()


async def test_failing_module_marks_the_export_failed(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await logged_in(db, login_as)
    use_exporters(monkeypatch, notes=notes_export, broken=broken_export)
    export_id = await request(client)

    assert await service.build_export(db, export_id) == "failed"

    doc = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert doc is not None and doc["status"] == "failed" and doc["error"] == "broken"
    assert doc["s3_key"] is None
    assert s3.list_objects_v2(Bucket="montaro-exports").get("KeyCount") == 0
    (item,) = (await client.get(EXPORTS)).json()["items"]
    assert item["status"] == "failed" and item["download_url"] is None


async def test_unsafe_file_name_fails_the_export(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await logged_in(db, login_as)
    use_exporters(monkeypatch, sneaky=traversal_export)
    export_id = await request(client)
    assert await service.build_export(db, export_id) == "failed"
    doc = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert doc is not None and doc["error"] == "sneaky"


@pytest.mark.parametrize(
    ("locale", "subject", "phrase"),
    [
        ("ro", "Exportul datelor tale este gata", "poate fi descărcată până pe"),
        ("en", "Your data export is ready", "can be downloaded until"),
    ],
)
async def test_success_email(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
    locale: str,
    subject: str,
    phrase: str,
) -> None:
    user = await logged_in(db, login_as, locale=locale)
    use_exporters(monkeypatch, notes=notes_export)
    await service.build_export(db, await request(client))
    (message,) = outbox
    assert message.to == user["email"] and message.subject == subject
    assert phrase in message.text and "/account/data" in message.text
    assert "/account/data" in message.html


@pytest.mark.parametrize(
    ("locale", "phrase"),
    [("ro", "Exportul nu a reușit; încearcă din nou."), ("en", "please try again")],
)
async def test_failure_email(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
    locale: str,
    phrase: str,
) -> None:
    user = await logged_in(db, login_as, locale=locale)
    use_exporters(monkeypatch, broken=broken_export)
    await service.build_export(db, await request(client))
    (message,) = outbox
    assert message.to == user["email"]
    assert phrase in message.text and "broken" not in message.text


async def test_list_shows_only_own_exports(
    client: AsyncClient, db: Database, login_as: LoginAs, queue: Queue
) -> None:
    other = await user_factory(db)
    await db[DATA_EXPORTS].insert_one(
        {
            "_id": uuid.uuid4(),
            "user_id": other["_id"],
            "status": "failed",
            "created_at": m.now(),
        }
    )
    await logged_in(db, login_as)
    assert (await client.get(EXPORTS)).json() == {"items": []}


async def test_delete_user_data_removes_files_and_records(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    s3: Any,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = await logged_in(db, login_as)
    use_exporters(monkeypatch, notes=notes_export)
    await service.build_export(db, await request(client))
    assert s3.list_objects_v2(Bucket="montaro-exports")["KeyCount"] == 1

    await delete_user_data(db, user["_id"])

    assert s3.list_objects_v2(Bucket="montaro-exports")["KeyCount"] == 0
    assert await db[DATA_EXPORTS].count_documents({}) == 0


def test_module_is_discovered() -> None:
    assert "data_export" in collect_deleters()
    assert "data_export" not in collect_exporters()  # the archive does not contain itself
    assert {f.__name__ for f in jobs.JOBS} == {"build_data_export", "cleanup_data_exports"}
    assert len(jobs.CRON_JOBS) == 1


async def test_storage_failure_marks_the_export_failed(
    client: AsyncClient,
    db: Database,
    login_as: LoginAs,
    queue: Queue,
    outbox: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """No bucket: the upload fails and the user is told, not shown a false success."""
    await logged_in(db, login_as)
    use_exporters(monkeypatch, notes=notes_export)
    export_id = await request(client)

    async def refuse(*args: Any, **kwargs: Any) -> None:
        raise RuntimeError("no storage")

    monkeypatch.setattr(type(storage("exports")), "put", refuse)
    assert await service.build_export(db, export_id) == "failed"
    doc = await db[DATA_EXPORTS].find_one({"_id": export_id})
    assert doc is not None and doc["error"] == "storage"
    assert len(outbox) == 1
