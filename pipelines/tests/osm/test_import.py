"""The `osm import` runner: steps, dry run, failures (issue #147)."""

import textwrap
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import typer
from montaro_api.core.db import CODEC_OPTIONS
from montaro_pipelines.common.db import connect
from montaro_pipelines.osm import cmd_import
from montaro_pipelines.osm.cmd_import import (
    ImportContext,
    Step,
    _parse_options,
    discover_steps,
    run_import,
)
from pymongo.database import Database

FIXTURE = Path(__file__).parents[1] / "fixtures/osm/load/trails.osm"
Db = Database[dict[str, Any]]
DATA = ("trails", "trail_ways", "trail_way_members", "pois", "trail_pois", "import_issues")


@pytest.fixture
def db(test_db_name: str) -> Iterator[Db]:
    from montaro_api.core.config import get_settings

    client = connect(get_settings().mongodb_url_test)
    try:
        yield client.get_database(test_db_name, codec_options=CODEC_OPTIONS)
    finally:
        client.close()


def _counts(db: Db) -> dict[str, int]:
    return {name: db[name].count_documents({}) for name in (*DATA, "import_runs")}


# --- fără bază de date -------------------------------------------------------------------


def test_pasii_reali_ruleaza_in_ordinea_prefixului() -> None:
    steps = discover_steps()
    assert [(s.order, s.name, s.post_commit) for s in steps] == [
        (10, "extract", False),
        (20, "assemble", False),
        (30, "load", False),
    ]


def _write_step(directory: Path, filename: str, name: str, post_commit: bool = False) -> None:
    (directory / filename).write_text(
        textwrap.dedent(
            f"""
            NAME = "{name}"
            POST_COMMIT = {post_commit}

            def run(ctx):
                ctx.data.setdefault("order", []).append(NAME)
            """
        ),
        encoding="utf-8",
    )


def test_un_pas_nou_step_35_ruleaza_la_locul_lui(tmp_path: Path) -> None:
    _write_step(tmp_path, "step_10_extract.py", "extract")
    _write_step(tmp_path, "step_20_assemble.py", "assemble")
    _write_step(tmp_path, "step_30_load.py", "load")
    _write_step(tmp_path, "step_100_after.py", "after", post_commit=True)
    _write_step(tmp_path, "step_35_test.py", "test")
    (tmp_path / "helpers.py").write_text("NAME = 'nu e un pas'\n", encoding="utf-8")

    steps = discover_steps(tmp_path, "test_steps_35")
    assert [s.name for s in steps] == ["extract", "assemble", "load", "test", "after"]
    assert [s.post_commit for s in steps] == [False, False, False, False, True]


def test_optiunile_generice_cheie_valoare() -> None:
    assert _parse_options(["a=1", "b = doi", "c="]) == {"a": "1", "b": "doi", "c": ""}
    with pytest.raises(typer.BadParameter):
        _parse_options(["fara-egal"])


def test_issue_urile_se_pun_in_coada_si_se_numara() -> None:
    ctx = ImportContext(db=None, run_id=uuid.uuid4(), pbf_path=FIXTURE)  # type: ignore[arg-type]
    ctx.issue("warning", "relation_gap", osm_type="r", osm_id=1)
    ctx.issue("warning", "relation_gap", osm_type="r", osm_id=2)
    assert ctx.stats["issues"] == {"relation_gap": 2}
    assert len(ctx.writes) == 1
    assert ctx.writes[0][0] == "import_issues"
    assert len(ctx.writes[0][1]) == 2


# --- cu MongoDB (doar în CI) ---------------------------------------------------------------


def test_dry_run_lasa_baza_neschimbata_si_afiseaza_statisticile(db: Db) -> None:
    before = _counts(db)
    result = run_import(db, FIXTURE, dry_run=True)
    assert result.status == "dry_run"
    assert _counts(db) == before
    assert result.stats["trails_inserted"] == 2
    assert result.stats["pois_inserted"] == 4
    assert result.stats["trail_pois"] == 2
    assert result.stats["relations_skipped"] == {"unsupported_route_type": 1, "empty_geometry": 1}


def test_comanda_dry_run_afiseaza_statisticile(
    db: Db, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    client = db.client
    monkeypatch.setattr(cmd_import, "connect", lambda: client)
    monkeypatch.setattr(cmd_import, "database_of", lambda _client: db)
    monkeypatch.setattr(client, "close", lambda: None)
    cmd_import.import_command(pbf=FIXTURE, dry_run=True, allow_mass_retire=False, opt=["x=1"])
    out = capsys.readouterr().out
    assert '"trails_inserted": 2' in out
    assert "dry_run" in out
    assert db.trails.count_documents({}) == 0


def _failing(ctx: ImportContext) -> None:
    raise RuntimeError("pasul a căzut")


def _queue_issue(ctx: ImportContext) -> None:
    ctx.issue("info", "test_issue")


def test_o_exceptie_intr_un_pas_anuleaza_tot_si_marcheaza_rularea_failed(db: Db) -> None:
    steps = [s for s in discover_steps() if s.order <= 30]
    steps.insert(2, Step(25, "queue", False, _queue_issue))
    steps.append(Step(35, "boom", False, _failing))
    result = run_import(db, FIXTURE, steps=steps)

    assert result.status == "failed"
    assert result.error == "RuntimeError: pasul a căzut"
    for name in DATA:
        assert db[name].count_documents({}) == 0, name
    run = db.import_runs.find_one({"_id": result.run_id})
    assert run is not None
    assert run["status"] == "failed"
    assert run["error"] == "RuntimeError: pasul a căzut"
    assert run["stats"]["trails_inserted"] == 2


def test_pasii_post_commit_ruleaza_dupa_scrierea_datelor(db: Db) -> None:
    seen: list[int] = []

    def after(ctx: ImportContext) -> None:
        seen.append(ctx.db.trails.count_documents({}))
        assert ctx.data["changed_trail_ids"]
        assert ("r", 10) in ctx.data["seen_trails"]

    steps = [*discover_steps(), Step(90, "after", True, after)]
    result = run_import(db, FIXTURE, steps=steps, options={"k": "v"})
    assert result.status == "succeeded", result.error
    assert seen == [2]
