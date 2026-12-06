"""Base schema (issue #22): migration round trip, normalization, constraints, audit trigger,
models matching the migration, and tools/check_migrations.py.

Needs the PostGIS test database from `make dev` (DATABASE_URL_TEST); skipped when unreachable.
"""

import asyncio
import importlib.util
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from montaro_api.core.config import get_settings
from montaro_api.core.models import Base, include_object
from sqlalchemy import Connection, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

API_DIR = Path(__file__).resolve().parents[2]
REPO = API_DIR.parents[1]
URL = get_settings().database_url_test


def _reachable() -> bool:
    async def ping() -> None:
        engine = create_async_engine(URL)
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
        finally:
            await engine.dispose()

    try:
        asyncio.run(asyncio.wait_for(ping(), timeout=5))
    except Exception:  # noqa: BLE001 - any failure means "no test database"
        return False
    return True


db = pytest.mark.skipif(not _reachable(), reason="baza de test indisponibilă: rulează `make dev`")


def alembic_config() -> Config:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", URL)
    cfg.attributes["configure_logger"] = False
    return cfg


@pytest.fixture(scope="module")
def migrated() -> Iterator[None]:
    cfg = alembic_config()
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "heads")
    yield


def run(sql: str, params: dict[str, Any] | None = None) -> list[Any]:
    async def go() -> list[Any]:
        engine: AsyncEngine = create_async_engine(URL)
        try:
            async with engine.begin() as conn:
                result = await conn.execute(text(sql), params or {})
                return list(result.all()) if result.returns_rows else []
        finally:
            await engine.dispose()

    return asyncio.run(go())


@db
def test_migration_round_trip() -> None:
    cfg = alembic_config()
    command.upgrade(cfg, "heads")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "heads")
    assert run("SELECT version_num FROM alembic_version") == [("0001_base",)]


@db
@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Vârful Omu", "varful omu"),
        ("Ţarcu", "tarcu"),
        ("Piatra-Craiului", "piatra craiului"),
        ("Hargita-hegység", "hargita hegyseg"),
        ("  Șaua   Strunga!! ", "saua strunga"),
    ],
)
def test_normalize(migrated: None, raw: str, expected: str) -> None:
    assert run("SELECT montaro_normalize(:raw)", {"raw": raw}) == [(expected,)]


@db
@pytest.mark.parametrize(
    "sql",
    [
        "INSERT INTO users (email, display_name, locale) VALUES ('a@b.ro', 'Ana', 'de')",
        "INSERT INTO users (email, display_name) VALUES ('c@b.ro', 'A')",
        "INSERT INTO trails (slug, osm_id, geom, length_m, activity) VALUES "
        "('x', 1, ST_GeomFromText('MULTILINESTRING((25 45, 25.1 45.1))', 4326), 10, 'flying')",
        "INSERT INTO trails (slug, osm_id, geom, length_m, effort) VALUES "
        "('y', 2, ST_GeomFromText('MULTILINESTRING((25 45, 25.1 45.1))', 4326), 10, 5)",
        "INSERT INTO trails (slug, osm_id, geom, length_m) VALUES "
        "('z', 3, ST_GeomFromText('MULTILINESTRING((25 45, 25.1 45.1))', 4326), -1)",
        "INSERT INTO pois (category, geom) VALUES "
        "('restaurant', ST_GeomFromText('POINT(25 45)', 4326))",
    ],
)
def test_constraints_reject_invalid(migrated: None, sql: str) -> None:
    with pytest.raises(IntegrityError):
        run(sql)


@db
def test_valid_rows_and_generated_columns(migrated: None) -> None:
    slug = f"t-{uuid.uuid4().hex[:8]}"
    rows = run(
        "INSERT INTO trails (slug, osm_id, name, geom, length_m, effort) VALUES (:slug, :osm_id, "
        "'Creasta Pietrei Craiului', "
        "ST_GeomFromText('MULTILINESTRING((25 45, 25.1 45.1))', 4326), 1200, 3) "
        "RETURNING name_normalized, activity, direction_confidence, status",
        {"slug": slug, "osm_id": abs(hash(slug)) % 10**9},
    )
    assert rows == [("creasta pietrei craiului", "hiking", "unknown", "active")]


@db
def test_updated_at_trigger(migrated: None) -> None:
    email = f"{uuid.uuid4().hex[:8]}@exemplu.ro"
    run(
        "INSERT INTO users (email, display_name, updated_at) VALUES (:e, 'Ana', now() - interval "
        "'1 day')",
        {"e": email},
    )
    run("UPDATE users SET display_name = 'Ana Maria' WHERE email = :e", {"e": email})
    rows = run(
        "SELECT updated_at > now() - interval '1 minute' FROM users WHERE email = :e", {"e": email}
    )
    assert rows == [(True,)]


@db
def test_audit_log_trigger(migrated: None) -> None:
    email = f"{uuid.uuid4().hex[:8]}@exemplu.ro"
    user_id = run(
        "INSERT INTO users (email, display_name) VALUES (:e, 'Admin') RETURNING id", {"e": email}
    )[0][0]
    recent = run(
        "INSERT INTO audit_log (actor_id, action) VALUES (:u, 'trail.hide') RETURNING id",
        {"u": user_id},
    )[0][0]
    old = run(
        "INSERT INTO audit_log (action, created_at) VALUES ('old', now() - interval '800 days') "
        "RETURNING id"
    )[0][0]

    with pytest.raises(DBAPIError, match="cannot be modified"):
        run("UPDATE audit_log SET action = 'changed' WHERE id = :id", {"id": recent})
    with pytest.raises(DBAPIError, match="cannot be deleted"):
        run("DELETE FROM audit_log WHERE id = :id", {"id": recent})

    # Clearing the actor is allowed, both directly and through ON DELETE SET NULL.
    run("DELETE FROM users WHERE id = :u", {"u": user_id})
    assert run("SELECT actor_id, action FROM audit_log WHERE id = :id", {"id": recent}) == [
        (None, "trail.hide")
    ]
    run("DELETE FROM audit_log WHERE id = :id", {"id": old})
    assert run("SELECT count(*) FROM audit_log WHERE id = :id", {"id": old}) == [(0,)]


@db
def test_models_match_migration(migrated: None) -> None:
    def diff(conn: Connection) -> list[Any]:
        ctx = MigrationContext.configure(
            conn, opts={"include_object": include_object, "compare_type": True}
        )
        return list(compare_metadata(ctx, Base.metadata))

    async def go() -> list[Any]:
        engine = create_async_engine(URL)
        try:
            async with engine.connect() as conn:
                return await conn.run_sync(diff)
        finally:
            await engine.dispose()

    assert asyncio.run(go()) == []


# tools/check_migrations.py ------------------------------------------------------------------


def _load_checker() -> Any:
    spec = importlib.util.spec_from_file_location(
        "check_migrations", REPO / "tools/check_migrations.py"
    )
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


MIGRATION = """
revision = "{rev}"
down_revision = {down!r}
branch_labels = {labels!r}
"""


def test_check_migrations_passes_on_repo() -> None:
    checker = _load_checker()
    assert checker.check(API_DIR / "migrations/versions") == []


def test_check_migrations_detects_two_heads(tmp_path: Path) -> None:
    checker = _load_checker()
    files = {
        "0001_base.py": ("0001_base", None, ("base",)),
        "trails_0001_create.py": ("trails_0001", "0001_base", ("trails",)),
        "trails_0002_first.py": ("trails_0002", "trails_0001", None),
        "trails_0003_second.py": ("trails_0003", "trails_0001", None),
    }
    for name, (rev, down, labels) in files.items():
        (tmp_path / name).write_text(MIGRATION.format(rev=rev, down=down, labels=labels))
    problems = checker.check(tmp_path)
    assert any("ramura trails are 2 head-uri" in p for p in problems)
    assert checker.main(["check_migrations.py", str(tmp_path)]) == 1


def test_check_migrations_rejects_bad_file_name(tmp_path: Path) -> None:
    checker = _load_checker()
    (tmp_path / "0001_base.py").write_text(
        MIGRATION.format(rev="0001_base", down=None, labels=("base",))
    )
    (tmp_path / "Trails-1.py").write_text(
        MIGRATION.format(rev="t1", down="0001_base", labels=("t",))
    )
    assert any("numele nu respectă" in p for p in checker.check(tmp_path))
