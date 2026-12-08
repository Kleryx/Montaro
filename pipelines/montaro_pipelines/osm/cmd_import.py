"""`montaro-pipelines osm import`: runs the steps in `osm/steps/` over a PBF extract (issue #147).

A step is a module `step_<NN>_<name>.py` with `NAME: str`, `POST_COMMIT: bool` and
`run(ctx) -> None`; steps run sorted by their numeric prefix, so a new step is just a new file.

MongoDB translation of "one transaction": steps never write directly. They queue bulk
operations with `ctx.write(...)` and issues with `ctx.issue(...)`; the runner applies the queue
only after every `POST_COMMIT = False` step succeeded. An exception discards the queue, so the
database is left as it was and the run is marked `failed`. `--dry-run` never applies the queue
(and creates no `import_runs` document). Each `POST_COMMIT = True` step then runs with its own
queue, applied when it succeeds. Applying the queue is not one MongoDB transaction (the CI
server is standalone and a Romania import is far above the transaction limits), but every
operation is an idempotent upsert by OSM id, so a failed apply is fixed by running again.
"""

import importlib
import importlib.util
import json
import re
import sys
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from types import ModuleType
from typing import Annotated, Any

import montaro_api.core.models as m
import structlog
import typer
from pymongo import InsertOne
from pymongo.database import Database

from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import RunStatus, Severity, finish_run, start_run
from montaro_pipelines.osm.load import WriteOp

Document = dict[str, Any]
STEPS_DIR = Path(__file__).parent / "steps"
STEPS_PACKAGE = "montaro_pipelines.osm.steps"
_STEP_FILE = re.compile(r"^step_(\d+)_\w+\.py$")

app = typer.Typer()
log = structlog.get_logger()


@dataclass(slots=True)
class ImportContext:
    db: Database[Document]
    run_id: uuid.UUID
    pbf_path: Path
    options: dict[str, str] = field(default_factory=dict)
    #: Shared between steps (extract, routes, seen ids, changed trails...).
    data: dict[str, Any] = field(default_factory=dict)
    stats: dict[str, Any] = field(default_factory=dict)
    #: Queued writes `(collection, operations)`, applied by the runner in order.
    writes: list[tuple[str, list[WriteOp]]] = field(default_factory=list)

    def write(self, collection: str, ops: list[WriteOp]) -> None:
        if ops:
            self.writes.append((collection, list(ops)))

    def issue(
        self,
        severity: Severity,
        code: str,
        *,
        osm_type: str | None = None,
        osm_id: int | None = None,
        trail_id: uuid.UUID | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        """Queues an `import_issues` document (written together with the data)."""
        doc = m.new_document(
            m.IMPORT_ISSUES,
            run_id=self.run_id,
            severity=severity,
            code=code,
            osm_type=osm_type,
            osm_id=osm_id,
            trail_id=trail_id,
            details=details,
        )
        if self.writes and self.writes[-1][0] == m.IMPORT_ISSUES:
            self.writes[-1][1].append(InsertOne(doc))
        else:
            self.writes.append((m.IMPORT_ISSUES, [InsertOne(doc)]))
        counts = self.stats.setdefault("issues", {})
        counts[code] = counts.get(code, 0) + 1


@dataclass(frozen=True, slots=True)
class Step:
    order: int
    name: str
    post_commit: bool
    run: Callable[[ImportContext], None]


def discover_steps(directory: Path = STEPS_DIR, package: str = STEPS_PACKAGE) -> list[Step]:
    """Every `step_<NN>_*.py` in `directory`, sorted by `NN` (then by file name)."""
    found: list[tuple[int, str, ModuleType]] = []
    for path in directory.iterdir():
        match = _STEP_FILE.match(path.name)
        if match is None:
            continue
        name = f"{package}.{path.stem}"
        module = sys.modules.get(name)
        if module is None:
            spec = importlib.util.spec_from_file_location(name, path)
            if spec is None or spec.loader is None:
                raise ImportError(f"cannot load step {path}")
            module = importlib.util.module_from_spec(spec)
            sys.modules[name] = module
            spec.loader.exec_module(module)
        found.append((int(match.group(1)), path.name, module))
    steps: list[Step] = []
    for order, _, module in sorted(found, key=lambda item: (item[0], item[1])):
        steps.append(
            Step(order, str(module.NAME), bool(getattr(module, "POST_COMMIT", False)), module.run)
        )
    return steps


def apply_writes(db: Database[Document], writes: list[tuple[str, list[WriteOp]]]) -> None:
    for collection, ops in writes:
        db[collection].bulk_write(ops, ordered=False)


def _timed(ctx: ImportContext, step: Step) -> None:
    started = time.monotonic()
    log.info("osm_import_step", step=step.name)
    step.run(ctx)
    seconds = round(time.monotonic() - started, 1)
    ctx.stats.setdefault("seconds", {})[step.name] = seconds
    log.info("osm_import_step_done", step=step.name, seconds=seconds)


@dataclass(frozen=True, slots=True)
class ImportResult:
    run_id: uuid.UUID
    status: str
    stats: dict[str, Any]
    error: str | None = None


def read_source(pbf_path: Path) -> Document:
    """The `.json` written next to the PBF by `osm download` (empty when missing)."""
    meta_path = pbf_path.with_suffix("").with_suffix(".json")
    if not meta_path.exists():
        return {}
    meta: Document = json.loads(meta_path.read_text(encoding="utf-8"))
    return meta


def _source_date(meta: Document) -> date | None:
    value = meta.get("date") or meta.get("last_modified")
    if not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def run_import(
    db: Database[Document],
    pbf_path: Path,
    *,
    options: dict[str, str] | None = None,
    dry_run: bool = False,
    steps: list[Step] | None = None,
) -> ImportResult:
    """Runs the steps; see the module docstring for the commit rules."""
    steps = discover_steps() if steps is None else steps
    meta = read_source(pbf_path)
    run_id = uuid.uuid4() if dry_run else start_run(db, "osm", meta.get("url"))
    ctx = ImportContext(db=db, run_id=run_id, pbf_path=pbf_path, options=dict(options or {}))

    def fail(exc: BaseException) -> ImportResult:
        # A step stops the import on purpose (e.g. `retirement_threshold_exceeded`, #190) by
        # raising an exception with a string `code`: the run is `aborted`, not `failed`.
        code = getattr(exc, "code", None)
        status: RunStatus = "aborted" if isinstance(code, str) else "failed"
        error = str(code) if status == "aborted" else f"{type(exc).__name__}: {exc}"
        log.error("osm_import_" + status, error=error, detail=str(exc))
        if not dry_run:
            finish_run(db, run_id, status, stats=_plain(ctx.stats), error=error)
        return ImportResult(run_id, status, ctx.stats, error)

    try:
        for step in steps:
            if not step.post_commit:
                _timed(ctx, step)
        if not dry_run:
            apply_writes(db, ctx.writes)
        ctx.writes = []
        for step in steps:
            if step.post_commit:
                _timed(ctx, step)
                if not dry_run:
                    apply_writes(db, ctx.writes)
                ctx.writes = []
    except Exception as exc:  # noqa: BLE001 - every failure is recorded on the run
        return fail(exc)

    if not dry_run:
        finish_run(
            db,
            run_id,
            "succeeded",
            stats=_plain(ctx.stats),
            source_date=_source_date(meta),
            source_checksum=meta.get("md5"),
        )
    return ImportResult(run_id, "dry_run" if dry_run else "succeeded", ctx.stats)


def _plain(stats: dict[str, Any]) -> dict[str, Any]:
    """Stats as JSON-compatible values (MongoDB keys must be strings)."""
    result: dict[str, Any] = json.loads(json.dumps(stats, default=str))
    return result


def _parse_options(values: list[str]) -> dict[str, str]:
    options: dict[str, str] = {}
    for value in values:
        key, sep, rest = value.partition("=")
        if not sep or not key:
            raise typer.BadParameter(f"--opt așteaptă cheie=valoare, nu „{value}”")
        options[key.strip()] = rest.strip()
    return options


@app.command("import")
def import_command(
    pbf: Annotated[Path, typer.Option(help="Extrasul PBF.", exists=True, dir_okay=False)],
    dry_run: Annotated[
        bool, typer.Option("--dry-run", help="Nu scrie nimic; afișează statisticile.")
    ] = False,
    allow_mass_retire: Annotated[
        bool, typer.Option("--allow-mass-retire", help="Permite retragerea multor trasee.")
    ] = False,
    opt: Annotated[
        list[str] | None, typer.Option("--opt", help="Opțiune pentru pași, cheie=valoare.")
    ] = None,
) -> None:
    """Importă traseele, potecile și POI-urile din extrasul OSM în MongoDB."""
    options = _parse_options(opt or [])
    if allow_mass_retire:
        options["allow_mass_retire"] = "true"
    client = connect()
    try:
        result = run_import(database_of(client), pbf, options=options, dry_run=dry_run)
    finally:
        client.close()
    typer.echo(json.dumps(_plain(result.stats), indent=2, ensure_ascii=False))
    if result.status in ("failed", "aborted"):
        typer.echo(f"Eroare: {result.error}", err=True)
        raise typer.Exit(1)
    typer.echo(f"Rularea {result.run_id}: {result.status}")
