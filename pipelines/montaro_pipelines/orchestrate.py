"""Reimportul săptămânal complet (issue #227): pașii, lock-ul și e-mailul de eșec.

Traducere din SQL în MongoDB:
- `pg_try_advisory_lock(727272)` -> un document în `pipeline_locks` (`_id` = numele lock-ului),
  luat atomic cu `find_one_and_update(upsert)`; expiră după `LOCK_TTL` ca un proces mort să nu
  blocheze pentru totdeauna. Colecția nu are validator, deci nu atinge `core/schema.py`.
- `SELECT search_refresh()` -> `montaro_api.modules.search.service.search_refresh`.
- inserarea în `map_data_versions` -> un document `{version, created_at}` (schema din `mapconfig`).

Ordinea: osm download, osm import, search refresh, map data version, routing build. La eșecul
unui pas se opresc restul, se trimite e-mail la `MONTARO_OPS_EMAIL` și rularea iese cu cod nenul.
Nu se folosește niciun API OSM live: datele vin doar din extrasul PBF descărcat.
"""

import asyncio
import shutil
import smtplib
import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import timedelta
from email.message import EmailMessage
from pathlib import Path
from typing import Any

import montaro_api.core.models as m
import structlog
from montaro_api.core.config import get_settings as get_api_settings
from montaro_api.core.db import database_of as async_database_of
from montaro_api.core.db import make_client as make_async_client
from montaro_api.modules.search.service import search_refresh
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.http import make_client as make_http_client
from montaro_pipelines.osm.cmd_import import run_import
from montaro_pipelines.osm.download import DownloadError, download
from montaro_pipelines.routing import build as routing

Document = dict[str, Any]

LOCK_NAME = "run-weekly"
LOCK_TTL = timedelta(hours=12)
LOCKS = "pipeline_locks"
MAP_DATA_VERSIONS = "map_data_versions"
ALREADY_RUNNING = "Importul rulează deja"

log = structlog.get_logger()


class StepFailed(Exception):
    """A step failed; the message is what the e-mail says."""

    def __init__(self, message: str, run_id: uuid.UUID | None = None) -> None:
        super().__init__(message)
        self.run_id = run_id


@dataclass(slots=True)
class WeeklyContext:
    db: Database[Document]
    data_dir: Path
    #: Shared between steps (the downloaded PBF, the import run).
    state: dict[str, Any] = field(default_factory=dict)
    #: One line per step: what it did (or why it was skipped).
    report: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class WeeklyStep:
    name: str
    run: Callable[[WeeklyContext], None]


@dataclass(frozen=True, slots=True)
class WeeklyResult:
    ok: bool
    locked: bool = False
    failed_step: str | None = None
    error: str | None = None
    run_id: uuid.UUID | None = None
    report: dict[str, str] = field(default_factory=dict)


# --- lock -------------------------------------------------------------------------------------


def acquire_lock(db: Database[Document], owner: str, name: str = LOCK_NAME) -> bool:
    """Takes the lock if it is free or expired; `False` when another run holds it."""
    now = m.now()
    try:
        taken = db[LOCKS].find_one_and_update(
            {"_id": name, "$or": [{"expires_at": {"$lte": now}}, {"expires_at": None}]},
            {"$set": {"owner": owner, "acquired_at": now, "expires_at": now + LOCK_TTL}},
            upsert=True,
        )
    except DuplicateKeyError:
        return False  # the document exists and has not expired
    del taken
    return True


def release_lock(db: Database[Document], owner: str, name: str = LOCK_NAME) -> None:
    db[LOCKS].update_one({"_id": name, "owner": owner}, {"$set": {"expires_at": None}})


# --- steps ------------------------------------------------------------------------------------


def step_download(ctx: WeeklyContext) -> None:
    settings = get_settings()
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
    try:
        with make_http_client() as http:
            result = download(
                dest=ctx.data_dir / "osm",
                http=http,
                s3_client=s3_client,
                bucket=settings.s3_bucket_data,
            )
    except DownloadError as exc:
        raise StepFailed(f"descărcarea extrasului OSM a eșuat: {exc}") from exc
    ctx.state["pbf"] = Path(result.path)
    ctx.report["osm download"] = f"{result.path} ({result.source})"


def step_import(ctx: WeeklyContext) -> None:
    result = run_import(ctx.db, ctx.state["pbf"])
    ctx.state["import_run_id"] = result.run_id
    if result.status in ("failed", "aborted"):
        raise StepFailed(f"importul OSM: {result.error}", result.run_id)
    ctx.report["osm import"] = f"rularea {result.run_id}: {result.status}"


async def _refresh() -> int:
    client = make_async_client(get_api_settings().mongodb_url)
    try:
        return await search_refresh(async_database_of(client))
    finally:
        await client.close()


def step_search_refresh(ctx: WeeklyContext) -> None:
    try:
        count = asyncio.run(_refresh())
    except Exception as exc:  # noqa: BLE001 - any failure stops the run and is reported
        raise StepFailed(f"reîmprospătarea căutării: {exc}", ctx.state.get("import_run_id")) from exc
    ctx.report["search refresh"] = f"{count} texte"


def step_map_data_version(ctx: WeeklyContext) -> None:
    stamp = m.now()
    stamp = stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)
    ctx.db[MAP_DATA_VERSIONS].insert_one(
        {"_id": uuid.uuid4(), "version": stamp, "created_at": stamp}
    )
    ctx.report["map data version"] = stamp.isoformat()


def step_routing(ctx: WeeklyContext) -> None:
    # `routing build` runs GraphHopper through `docker compose`; without the Docker CLI (the
    # pipelines image has none) the step is skipped and reported as such, never as a success.
    if shutil.which("docker") is None:
        log.warning("weekly_routing_skipped", reason="docker_unavailable")
        ctx.report["routing build"] = "omis: Docker indisponibil; rulează `routing build` pe gazdă"
        return
    try:
        result = routing.build_routing(ctx.data_dir, pbf=ctx.state.get("pbf"))
    except (routing.RoutingBuildError, OSError) as exc:
        raise StepFailed(f"rutarea: {exc}", ctx.state.get("import_run_id")) from exc
    ctx.report["routing build"] = f"{result.pbf}, {result.hgt_tiles} tile-uri HGT"


STEPS: tuple[WeeklyStep, ...] = (
    WeeklyStep("osm download", step_download),
    WeeklyStep("osm import", step_import),
    WeeklyStep("search refresh", step_search_refresh),
    WeeklyStep("map data version", step_map_data_version),
    WeeklyStep("routing build", step_routing),
)


# --- e-mail -----------------------------------------------------------------------------------


def report_link(run_id: uuid.UUID | None) -> str:
    base = get_api_settings().web_url.rstrip("/")
    return f"{base}/admin/imports/{run_id}" if run_id else f"{base}/admin/imports"


def send_failure_email(
    to: str, step: str, error: str, run_id: uuid.UUID | None, *, send: Callable[..., None] | None = None
) -> None:
    """The failure notice: step, error and a link to the report. Raises on SMTP errors."""
    settings = get_api_settings()
    message = EmailMessage()
    message["From"] = settings.mail_from
    message["To"] = to
    message["Subject"] = f"Montaro: reimportul săptămânal a eșuat la „{step}”"
    message.set_content(f"Pasul: {step}\nEroarea: {error}\nRaport: {report_link(run_id)}\n")
    if send is not None:
        send(message)
        return
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        if settings.smtp_start_tls:
            smtp.starttls()
        if settings.smtp_username and settings.smtp_password:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


# --- run --------------------------------------------------------------------------------------


def run_weekly(
    db: Database[Document],
    data_dir: Path,
    *,
    steps: Sequence[WeeklyStep] = STEPS,
    ops_email: str | None = None,
    send: Callable[..., None] | None = None,
) -> WeeklyResult:
    """Runs the steps in order under the lock; the first failure stops the rest."""
    owner = str(uuid.uuid4())
    if not acquire_lock(db, owner):
        return WeeklyResult(ok=True, locked=True)
    ctx = WeeklyContext(db=db, data_dir=data_dir)
    try:
        for step in steps:
            log.info("weekly_step", step=step.name)
            try:
                step.run(ctx)
            except Exception as exc:  # noqa: BLE001 - the first failure stops the run
                run_id = getattr(exc, "run_id", None) or ctx.state.get("import_run_id")
                error = str(exc) or type(exc).__name__
                log.error("weekly_step_failed", step=step.name, error=error)
                if ops_email:
                    try:
                        send_failure_email(ops_email, step.name, error, run_id, send=send)
                    except Exception as mail_exc:  # noqa: BLE001
                        log.error("weekly_email_failed", error=str(mail_exc))
                else:
                    log.error("weekly_email_not_configured", detail="MONTARO_OPS_EMAIL lipsește")
                return WeeklyResult(False, False, step.name, error, run_id, ctx.report)
        return WeeklyResult(ok=True, report=ctx.report)
    finally:
        release_lock(db, owner)
