"""import_runs and import_issues helpers (MongoDB)."""

import uuid
from datetime import UTC, date, datetime
from typing import Any

import pytest
from bson import ObjectId
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import insert_batched
from montaro_pipelines.common.runs import add_issue, finish_run, start_run
from pymongo.database import Database
from pymongo.errors import WriteError

Db = Database[dict[str, Any]]


def test_settings_read_mongodb_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MONGODB_URL", "mongodb://db:27017/montaro")
    monkeypatch.setenv("DATA_DIR", "data-test")
    settings = get_settings()
    assert settings.mongodb_url == "mongodb://db:27017/montaro"
    assert str(settings.data_dir) == "data-test"


def test_run_lifecycle(db: Db) -> None:
    run_id = start_run(db, "osm", "https://download.geofabrik.de/europe/romania-latest.osm.pbf")
    assert isinstance(run_id, uuid.UUID)
    run = db.import_runs.find_one({"_id": run_id})
    assert run is not None
    assert (run["status"], run["stats"], run.get("finished_at")) == ("running", {}, None)

    issue = add_issue(
        db, run_id, "warning", "relation_gap", osm_type="r", osm_id=123, details={"gap_m": 40}
    )
    assert isinstance(issue, ObjectId)
    finish_run(
        db,
        run_id,
        "succeeded",
        stats={"trails": 2},
        source_date=date(2026, 12, 5),
        source_checksum="abc",
    )

    run = db.import_runs.find_one({"_id": run_id})
    assert run is not None
    assert run["status"] == "succeeded"
    assert run["stats"] == {"trails": 2}
    assert run["source_date"] == datetime(2026, 12, 5, tzinfo=UTC)
    assert run["source_checksum"] == "abc"
    assert run["finished_at"] is not None
    stored = db.import_issues.find_one({"_id": issue})
    assert stored is not None
    assert (
        stored["run_id"],
        stored["severity"],
        stored["code"],
        stored["osm_id"],
        stored["details"],
    ) == (
        run_id,
        "warning",
        "relation_gap",
        123,
        {"gap_m": 40},
    )


def test_cannot_finish_twice(db: Db) -> None:
    run_id = start_run(db, "dem")
    finish_run(db, run_id, "failed", error="DEM tile missing")
    with pytest.raises(ValueError, match="is not running"):
        finish_run(db, run_id, "succeeded")


def test_validator_rejects_invalid_values(db: Db) -> None:
    run_id = start_run(db, "osm")
    with pytest.raises(WriteError):
        add_issue(db, run_id, "fatal", "x")  # type: ignore[arg-type]
    with pytest.raises(WriteError):
        start_run(db, "weather")  # type: ignore[arg-type]


def test_insert_batched(db: Db) -> None:
    docs = ({"_id": i, "name": f"Vârf {i}"} for i in range(2500))
    assert insert_batched(db.batch_probe, docs, batch_size=1000) == 2500
    assert db.batch_probe.count_documents({}) == 2500
