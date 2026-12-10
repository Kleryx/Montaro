"""`python -m montaro_api.cli hut_status import-programs`: the hut schedules found online (#793)."""

import asyncio
import json
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import typer

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, database_of, make_client
from montaro_api.modules.hut_status.schema import HUT_PROGRAMS

PROGRAMS_FILE = Path(__file__).parent / "data" / "programs.json"

app = typer.Typer(help="Hut status and schedules.", no_args_is_help=True)


@app.callback()
def hut_status() -> None:
    """Hut status and schedules."""


async def run_import(db: Database, entries: list[dict[str, Any]]) -> dict[str, int]:
    """Upserts the public-source schedules; never replaces one a keeper has set."""
    counts = {"saved": 0, "kept_keeper": 0, "missing_poi": 0}
    for entry in entries:
        poi_id = uuid.UUID(entry["poi_id"])
        if await db[m.POIS].find_one({"_id": poi_id}, {"_id": 1}) is None:
            counts["missing_poi"] += 1
            continue
        current = await db[HUT_PROGRAMS].find_one({"_id": poi_id}, {"origin": 1})
        if current is not None and current.get("origin") == "keeper":
            counts["kept_keeper"] += 1
            continue
        checked = datetime.fromisoformat(entry["checked_at"]).replace(tzinfo=UTC)
        values = {
            "state": entry["state"],
            "months": entry.get("months"),
            "phones": entry.get("phones") or [],
            "website": entry.get("website"),
            "note_ro": entry.get("note_ro"),
            "note_en": entry.get("note_en"),
            "sources": entry.get("sources") or [],
            "source_date": entry.get("source_date"),
            "origin": "public_source",
            "checked_at": checked,
            "updated_by": None,
        }
        await db[HUT_PROGRAMS].update_one({"_id": poi_id}, {"$set": values}, upsert=True)
        counts["saved"] += 1
    return counts


async def _import(path: Path) -> dict[str, int]:
    entries = json.loads(path.read_text(encoding="utf-8"))
    client = make_client(get_settings().mongodb_url)
    try:
        return await run_import(database_of(client), entries)
    finally:
        await client.close()


@app.command("import-programs")
def import_programs(path: Path = PROGRAMS_FILE) -> None:
    """Load `data/programs.json` into `hut_programs`."""
    counts = asyncio.run(_import(path))
    typer.echo(
        f"Saved {counts['saved']}; kept {counts['kept_keeper']} set by keepers; "
        f"{counts['missing_poi']} without a matching place."
    )
