"""Helpers for the export tests: a recording job queue and two test modules that export data."""

import uuid
from typing import Any

import pytest
from fastapi import FastAPI
from montaro_api.core.db import Database
from montaro_api.modules.data_export import service
from montaro_api.modules.data_export.queue import get_enqueue
from montaro_api.modules.data_export.settings import get_data_export_settings


class Queue:
    def __init__(self) -> None:
        self.jobs: list[tuple[str, str]] = []
        self.fail = False

    async def __call__(self, function: str, *args: str) -> None:
        if self.fail:
            raise ConnectionError("redis is down")
        self.jobs.append((function, *args))  # type: ignore[arg-type]


@pytest.fixture
def queue(app: FastAPI) -> Queue:
    recorded = Queue()
    app.dependency_overrides[get_enqueue] = lambda: recorded
    return recorded


@pytest.fixture(autouse=True)
def fresh_settings() -> Any:
    get_data_export_settings.cache_clear()
    yield
    get_data_export_settings.cache_clear()


async def trails_export(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    return {"items": [{"slug": "omu"}], "_files": {"route.gpx": b"<gpx/>", "sub/a.txt": b"a"}}


async def notes_export(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    return {"notes": ["unu", "două"]}


async def broken_export(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    raise RuntimeError("boom")


async def traversal_export(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    return {"_files": {"../evil.txt": b"x"}}


def use_exporters(monkeypatch: pytest.MonkeyPatch, **exporters: Any) -> None:
    monkeypatch.setattr(service, "collect_exporters", lambda: exporters)
