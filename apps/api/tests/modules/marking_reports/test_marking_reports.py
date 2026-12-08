"""Create, public list, editors' list, status changes, export, moderation and data export/delete."""

import csv
import io
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from factories import AREA_GEOM, area_factory, trail_factory, user_factory
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.marking_reports import admin_export
from montaro_api.modules.marking_reports.delete import delete_user_data
from montaro_api.modules.marking_reports.export import export_user_data
from montaro_api.modules.marking_reports.moderation import HANDLERS
from montaro_api.modules.marking_reports.schema import MARKING_REPORTS
from montaro_api.modules.marking_reports.schemas import AdminMarkingReport
from montaro_api.modules.photos.schema import PHOTOS
from shapely.geometry import shape

from .conftest import (
    ADMIN_URL,
    INSIDE,
    OUTSIDE,
    URL,
    body,
    insert_report,
    point,
    report,
    verified_user,
)

LoginAs = Any
FAR_AREA = {
    "type": "MultiPolygon",
    "coordinates": [[[[23.9, 46.4], [24.1, 46.4], [24.1, 46.6], [23.9, 46.6], [23.9, 46.4]]]],
}


async def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def as_user(db: Database, login_as: LoginAs, **fields: Any) -> dict[str, Any]:
    user = await verified_user(db, **fields)
    await login_as(user)
    return user


async def as_editor(db: Database, login_as: LoginAs) -> None:
    await login_as(await user_factory(db), roles=["editor"])


async def as_park_admin(db: Database, login_as: LoginAs, area: dict[str, Any]) -> None:
    await login_as(await user_factory(db), roles=[("park_admin", "area", area["_id"])])


async def insert_photo(db: Database, report_id: uuid.UUID, status: str) -> uuid.UUID:
    now = datetime.now(UTC)
    photo_id = uuid.uuid4()
    await db[PHOTOS].insert_one(
        {
            "_id": photo_id,
            "author_id": uuid.uuid4(),
            "upload_id": uuid.uuid4(),
            "target_type": "marking_report",
            "target_id": report_id,
            "status": status,
            "rejected_reason": None,
            "caption": None,
            "alt_text": None,
            "location": None,
            "taken_at": None,
            "created_at": now,
            "updated_at": now,
        }
    )
    return photo_id


# --- create ----------------------------------------------------------------------------------


async def test_create_returns_the_report_without_the_author(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    trail = await trail_factory(db)
    created = await report(client, trail_id=str(trail["_id"]))
    assert set(created) == {
        "id", "trail_id", "geometry", "kind", "text", "observed_on", "photos_count", "created_at",
    }  # fmt: skip
    assert created["trail_id"] == str(trail["_id"])
    assert created["geometry"] == point()
    assert created["photos_count"] == 0
    stored = await db[MARKING_REPORTS].find_one({"_id": uuid.UUID(created["id"])})
    assert stored is not None
    assert (stored["user_id"], stored["status"], stored["hidden"]) == (user["_id"], "open", False)
    assert stored["note"] is None


async def test_requires_session_and_verified_email(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    assert (await client.post(URL, json=body())).status_code == 401
    await login_as(await user_factory(db))
    response = await client.post(URL, json=body())
    assert (response.status_code, await code(response)) == (403, "email_not_verified")


async def test_text_is_optional_trimmed_and_limited(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    assert (await report(client, text="  Lipsește.  "))["text"] == "Lipsește."
    assert (await report(client, text="   "))["text"] is None
    assert (await report(client, text=None))["text"] is None
    assert (await client.post(URL, json=body(text="x" * 501))).status_code == 422
    assert (await client.post(URL, json=body(text="x" * 500))).status_code == 201


async def test_kind_must_be_known(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    for kind in ("missing", "damaged", "confusing", "painted_over", "other"):
        assert (await report(client, kind=kind))["kind"] == kind
    assert (await client.post(URL, json=body(kind="stolen"))).status_code == 422


async def test_observed_on_window(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    today = datetime.now(UTC).date()
    future = await client.post(URL, json=body(observed_on=(today + timedelta(days=2)).isoformat()))
    assert (future.status_code, await code(future)) == (422, "validation_error")
    old = await client.post(URL, json=body(observed_on=(today - timedelta(days=400)).isoformat()))
    assert (old.status_code, await code(old)) == (422, "validation_error")
    assert (await client.post(URL, json=body(observed_on="not-a-date"))).status_code == 422
    assert (
        await client.post(URL, json=body(observed_on=(today - timedelta(days=30)).isoformat()))
    ).status_code == 201


@pytest.mark.parametrize(
    ("geometry", "error"),
    [
        ({"type": "LineString", "coordinates": [[25.0, 45.0], [25.1, 45.1]]}, "invalid_geometry"),
        ({"type": "Point", "coordinates": []}, "invalid_geometry"),
        ({"type": "Point", "coordinates": [2.35, 48.85]}, "outside_coverage"),
    ],
)
async def test_geometry_is_validated(
    client: AsyncClient, db: Database, login_as: LoginAs, geometry: Any, error: str
) -> None:
    await as_user(db, login_as)
    response = await client.post(URL, json=body(geometry=geometry))
    assert (response.status_code, await code(response)) == (422, error)


async def test_unknown_or_hidden_trail_is_refused(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    missing = await client.post(URL, json=body(trail_id=str(uuid.uuid4())))
    assert (missing.status_code, await code(missing)) == (404, "not_found")
    hidden = await trail_factory(db, status="hidden")
    assert (await client.post(URL, json=body(trail_id=str(hidden["_id"])))).status_code == 404


async def test_at_most_ten_reports_per_day(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    for _ in range(10):
        await report(client)
    refused = await client.post(URL, json=body())
    assert (refused.status_code, await code(refused)) == (429, "rate_limited")
    assert int(refused.headers["Retry-After"]) > 0
    # Other users are not affected.
    await as_user(db, login_as)
    assert (await client.post(URL, json=body())).status_code == 201


async def test_reports_older_than_a_day_do_not_count(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    long_ago = datetime.now(UTC) - timedelta(days=2)
    for _ in range(10):
        await insert_report(db, user_id=user["_id"], created_at=long_ago)
    assert (await client.post(URL, json=body())).status_code == 201


# --- public list -----------------------------------------------------------------------------


async def test_public_list_has_open_reports_only_and_no_author(
    client: AsyncClient, db: Database
) -> None:
    visible = await insert_report(db, text="Marcaj dispărut.")
    for status in ("forwarded", "fixed", "rejected"):
        await insert_report(db, status=status)
    await insert_report(db, hidden=True)
    response = await client.get(URL)  # no session needed
    assert response.status_code == 200
    items = response.json()["items"]
    assert [i["id"] for i in items] == [str(visible["_id"])]
    assert set(items[0]) == {
        "id", "trail_id", "geometry", "kind", "text", "observed_on", "photos_count", "created_at",
    }  # fmt: skip
    assert str(visible["user_id"]) not in response.text


async def test_public_list_filters_by_bbox(client: AsyncClient, db: Database) -> None:
    near = await insert_report(db, geometry=point(INSIDE))
    await insert_report(db, geometry=point(OUTSIDE))
    response = await client.get(URL, params={"bbox": "25.4,45.3,25.6,45.5"})
    assert [i["id"] for i in response.json()["items"]] == [str(near["_id"])]
    bad = await client.get(URL, params={"bbox": "25.6,45.3,25.4,45.5"})
    assert (bad.status_code, await code(bad)) == (422, "invalid_bbox")


async def test_public_list_is_newest_first_and_counts_visible_photos(
    client: AsyncClient, db: Database
) -> None:
    now = datetime.now(UTC)
    older = await insert_report(db, created_at=now - timedelta(hours=2))
    newer = await insert_report(db, created_at=now - timedelta(hours=1))
    for status in ("visible", "visible", "pending_review", "rejected"):
        await insert_photo(db, older["_id"], status)
    items = (await client.get(URL)).json()["items"]
    assert [i["id"] for i in items] == [str(newer["_id"]), str(older["_id"])]
    assert [i["photos_count"] for i in items] == [0, 2]


# --- editors ---------------------------------------------------------------------------------


async def test_admin_endpoints_need_an_editor_role(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    assert (await client.get(ADMIN_URL)).status_code == 401
    await login_as(await user_factory(db), roles=["moderator"])
    for path in (ADMIN_URL, f"{ADMIN_URL}/export"):
        response = await client.get(path)
        assert (response.status_code, await code(response)) == (403, "forbidden")
    patch = await client.patch(f"{ADMIN_URL}/{uuid.uuid4()}", json={"status": "fixed"})
    assert patch.status_code == 403


async def test_editor_lists_by_status_without_the_author(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db, name="Bușteni – Omu")
    open_ = await insert_report(db, trail_id=trail["_id"])
    await insert_report(db, status="fixed", note="Refăcut în iulie.")
    await insert_report(db, hidden=True)
    await as_editor(db, login_as)
    everything = (await client.get(ADMIN_URL)).json()["items"]
    assert len(everything) == 2  # the hidden one is for the moderators
    assert all("user_id" not in i and "author" not in i for i in everything)
    only_open = (await client.get(ADMIN_URL, params={"status": "open"})).json()["items"]
    assert [i["id"] for i in only_open] == [str(open_["_id"])]
    assert only_open[0]["trail_name"] == "Bușteni – Omu"
    assert (await client.get(ADMIN_URL, params={"status": "weird"})).status_code == 422


async def test_editor_filters_by_area(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    area = await area_factory(db, geom=AREA_GEOM)
    inside = await insert_report(db, geometry=point(INSIDE))
    await insert_report(db, geometry=point(OUTSIDE))
    await as_editor(db, login_as)
    items = (await client.get(ADMIN_URL, params={"area_id": str(area["_id"])})).json()["items"]
    assert [i["id"] for i in items] == [str(inside["_id"])]
    unknown = await client.get(ADMIN_URL, params={"area_id": str(uuid.uuid4())})
    assert (unknown.status_code, await code(unknown)) == (404, "not_found")


async def test_status_change_saves_the_note_and_is_audited(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    target = await insert_report(db)
    await as_editor(db, login_as)
    response = await client.patch(
        f"{ADMIN_URL}/{target['_id']}", json={"status": "forwarded", "note": " Trimis la parc. "}
    )
    assert response.status_code == 200, response.text
    assert (response.json()["status"], response.json()["note"]) == ("forwarded", "Trimis la parc.")
    stored = await db[MARKING_REPORTS].find_one({"_id": target["_id"]})
    assert stored is not None
    assert (stored["status"], stored["note"]) == ("forwarded", "Trimis la parc.")
    entry = await db[m.AUDIT_LOG].find_one({"action": "marking_report.update"})
    assert entry is not None
    assert (entry["target_type"], entry["target_id"]) == ("marking_report", str(target["_id"]))
    assert entry["before"] == {"status": "open", "note": None}
    assert entry["after"] == {"status": "forwarded", "note": "Trimis la parc."}
    # Without `note` the note stays; with an empty one it is cleared.
    again = await client.patch(f"{ADMIN_URL}/{target['_id']}", json={"status": "fixed"})
    assert again.json()["note"] == "Trimis la parc."
    cleared = await client.patch(
        f"{ADMIN_URL}/{target['_id']}", json={"status": "fixed", "note": ""}
    )
    assert cleared.json()["note"] is None
    assert await db[m.AUDIT_LOG].count_documents({"action": "marking_report.update"}) == 3


async def test_status_change_is_validated(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    target = await insert_report(db)
    hidden = await insert_report(db, hidden=True)
    await as_editor(db, login_as)
    url = f"{ADMIN_URL}/{target['_id']}"
    assert (await client.patch(url, json={"status": "done"})).status_code == 422
    assert (await client.patch(url, json={})).status_code == 422
    assert (await client.patch(url, json={"status": "fixed", "note": "x" * 501})).status_code == 422
    assert (
        await client.patch(f"{ADMIN_URL}/{hidden['_id']}", json={"status": "fixed"})
    ).status_code == 404
    assert (
        await client.patch(f"{ADMIN_URL}/{uuid.uuid4()}", json={"status": "fixed"})
    ).status_code == 404
    assert await db[m.AUDIT_LOG].count_documents({"action": "marking_report.update"}) == 0


# --- park admin ------------------------------------------------------------------------------


async def test_park_admin_sees_and_changes_only_their_area(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    area = await area_factory(db, geom=AREA_GEOM)
    far_area = await area_factory(db, geom=FAR_AREA)
    mine = await insert_report(db, geometry=point(INSIDE))
    other = await insert_report(db, geometry=point(OUTSIDE))
    await as_park_admin(db, login_as, area)

    items = (await client.get(ADMIN_URL)).json()["items"]
    assert [i["id"] for i in items] == [str(mine["_id"])]
    own = await client.get(ADMIN_URL, params={"area_id": str(area["_id"])})
    assert [i["id"] for i in own.json()["items"]] == [str(mine["_id"])]
    foreign = await client.get(ADMIN_URL, params={"area_id": str(far_area["_id"])})
    assert (foreign.status_code, await code(foreign)) == (403, "forbidden")

    assert (
        await client.patch(f"{ADMIN_URL}/{mine['_id']}", json={"status": "fixed"})
    ).status_code == 200
    refused = await client.patch(f"{ADMIN_URL}/{other['_id']}", json={"status": "fixed"})
    assert (refused.status_code, await code(refused)) == (403, "forbidden")
    untouched = await db[MARKING_REPORTS].find_one({"_id": other["_id"]})
    assert untouched is not None and untouched["status"] == "open"


async def test_park_admin_exports_only_their_area(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    area = await area_factory(db, geom=AREA_GEOM)
    far_area = await area_factory(db, geom=FAR_AREA)
    mine = await insert_report(db, geometry=point(INSIDE))
    await insert_report(db, geometry=point(OUTSIDE))
    await as_park_admin(db, login_as, area)
    for fmt in ("geojson", "csv"):
        response = await client.get(f"{ADMIN_URL}/export", params={"format": fmt})
        assert response.status_code == 200
        assert str(mine["_id"]) in response.text
    geojson = (await client.get(f"{ADMIN_URL}/export")).json()
    assert [f["id"] for f in geojson["features"]] == [str(mine["_id"])]
    foreign = await client.get(f"{ADMIN_URL}/export", params={"area_id": str(far_area["_id"])})
    assert foreign.status_code == 403


async def test_park_admin_without_a_usable_area_sees_nothing(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await insert_report(db)
    await login_as(await user_factory(db), roles=[("park_admin", "area", uuid.uuid4())])
    assert (await client.get(ADMIN_URL)).json() == {"items": []}
    assert (await client.get(f"{ADMIN_URL}/export")).json()["features"] == []


# --- export ----------------------------------------------------------------------------------


async def test_geojson_export_is_valid_and_has_no_author(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db, name="Bușteni – Omu")
    target = await insert_report(
        db, trail_id=trail["_id"], kind="painted_over", text="Acoperit cu vopsea.", note="Notă"
    )
    await insert_report(db, status="fixed")
    await insert_photo(db, target["_id"], "visible")
    await as_editor(db, login_as)
    response = await client.get(f"{ADMIN_URL}/export", params={"format": "geojson"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/geo+json")
    assert "attachment" in response.headers["content-disposition"]
    data = response.json()
    assert data["type"] == "FeatureCollection"
    assert len(data["features"]) == 1  # `status` defaults to `open`
    feature = data["features"][0]
    assert feature["type"] == "Feature"
    assert shape(feature["geometry"]).geom_type == "Point"
    assert feature["geometry"]["coordinates"] == INSIDE
    assert feature["properties"] == {
        "id": str(target["_id"]),
        "kind": "painted_over",
        "status": "open",
        "observed_on": target["observed_on"].date().isoformat(),
        "trail_id": str(trail["_id"]),
        "trail_name": "Bușteni – Omu",
        "text": "Acoperit cu vopsea.",
        "note": "Notă",
        "photos_count": 1,
        "created_at": target["created_at"].isoformat().replace("+00:00", "Z"),
    }
    assert str(target["user_id"]) not in response.text


async def test_export_status_filter(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await insert_report(db)
    await insert_report(db, status="forwarded")
    await insert_report(db, status="fixed")
    await as_editor(db, login_as)

    async def count(status: str) -> int:
        response = await client.get(f"{ADMIN_URL}/export", params={"status": status})
        assert response.status_code == 200
        return len(response.json()["features"])

    assert [await count(s) for s in ("open", "forwarded", "fixed", "rejected", "all")] == [
        1, 1, 1, 0, 3,
    ]  # fmt: skip
    assert (await client.get(f"{ADMIN_URL}/export", params={"status": "weird"})).status_code == 422
    assert (await client.get(f"{ADMIN_URL}/export", params={"format": "xml"})).status_code == 422


async def test_csv_export(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    target = await insert_report(db, text='=HYPERLINK("http://x")', note="a, b")
    await as_editor(db, login_as)
    response = await client.get(f"{ADMIN_URL}/export", params={"format": "csv"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"].endswith('.csv"')
    rows = list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert rows[0] == list(admin_export.COLUMNS)
    row = dict(zip(rows[0], rows[1], strict=True))
    assert (row["id"], row["kind"], row["status"]) == (str(target["_id"]), "missing", "open")
    assert (float(row["lon"]), float(row["lat"])) == tuple(INSIDE)
    assert row["text"] == '\'=HYPERLINK("http://x")'  # not a formula
    assert row["note"] == "a, b"
    assert "user" not in ",".join(rows[0])


def _admin_report(**overrides: Any) -> AdminMarkingReport:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "trail_id": None,
        "geometry": point(),
        "kind": "missing",
        "text": None,
        "observed_on": datetime(2026, 7, 1, tzinfo=UTC).date(),
        "photos_count": 0,
        "created_at": datetime(2026, 7, 2, 8, 0, tzinfo=UTC),
        "status": "open",
        "note": None,
        "trail_name": None,
        "updated_at": datetime(2026, 7, 2, 8, 0, tzinfo=UTC),
    }
    return AdminMarkingReport(**{**values, **overrides})


def test_export_formats_without_a_database() -> None:
    reports = [_admin_report(text="Ștearsă"), _admin_report(note="@cineva", kind="other")]
    data = json.loads(admin_export.to_geojson(reports))
    assert data["type"] == "FeatureCollection"
    assert [f["properties"]["text"] for f in data["features"]] == ["Ștearsă", None]
    assert "Ștearsă" in admin_export.to_geojson(reports)  # not escaped to \u...
    rows = list(csv.reader(io.StringIO(admin_export.to_csv(reports))))
    assert len(rows) == 3
    assert rows[2][rows[0].index("note")] == "'@cineva"
    assert rows[1][rows[0].index("trail_id")] == ""
    empty = json.loads(admin_export.to_geojson([]))
    assert empty == {"type": "FeatureCollection", "features": []}
    assert list(csv.reader(io.StringIO(admin_export.to_csv([])))) == [list(admin_export.COLUMNS)]


# --- moderation, data export and delete ------------------------------------------------------


async def test_moderation_hide_unhide_delete(client: AsyncClient, db: Database) -> None:
    handler = HANDLERS["marking_report"]
    author = await user_factory(db, display_name="Ion Pop")
    target = await insert_report(db, user_id=author["_id"], text="Lipsește", kind="missing")
    preview = await handler.preview(db, target["_id"])
    assert preview is not None
    assert preview["text"] == "missing: Lipsește"
    assert preview["author"] == {"id": author["_id"], "display_name": "Ion Pop"}
    assert await handler.preview(db, uuid.uuid4()) is None

    await handler.hide(db, target["_id"])
    assert (await client.get(URL)).json() == {"items": []}
    stored = await db[MARKING_REPORTS].find_one({"_id": target["_id"]})
    assert stored is not None and (stored["hidden"], stored["status"]) == (True, "open")
    await handler.unhide(db, target["_id"])
    assert len((await client.get(URL)).json()["items"]) == 1

    await handler.delete(db, target["_id"])
    assert await db[MARKING_REPORTS].count_documents({}) == 0


async def test_delete_removes_the_photos_too(db: Database, s3: Any) -> None:
    target = await insert_report(db)
    await insert_photo(db, target["_id"], "pending_review")
    await HANDLERS["marking_report"].delete(db, target["_id"])
    assert await db[MARKING_REPORTS].count_documents({}) == 0
    assert await db[PHOTOS].count_documents({"target_id": target["_id"]}) == 0


async def test_user_data_export_and_delete(db: Database, s3: Any) -> None:
    user = await user_factory(db)
    other = await user_factory(db)
    mine = await insert_report(db, user_id=user["_id"], text="Ștearsă", note="intern")
    await insert_report(db, user_id=other["_id"])
    await insert_photo(db, mine["_id"], "visible")

    exported = await export_user_data(db, user["_id"])
    assert [r["id"] for r in exported["marking_reports"]] == [str(mine["_id"])]
    row = exported["marking_reports"][0]
    assert (row["kind"], row["text"], row["status"]) == ("missing", "Ștearsă", "open")
    assert row["geometry"] == point()
    assert "note" not in row

    await delete_user_data(db, user["_id"])
    assert [d["user_id"] async for d in db[MARKING_REPORTS].find()] == [other["_id"]]
    assert await db[PHOTOS].count_documents({"target_id": mine["_id"]}) == 0
    assert (await export_user_data(db, user["_id"]))["marking_reports"] == []
