"""`python -m montaro_api.cli billing migrate-supporter-to-plus`: one-time rename of the plans."""

import asyncio

import typer

from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, database_of, make_client
from montaro_api.modules.billing.schema import SUBSCRIPTIONS
from montaro_api.modules.billing.schemas import LEGACY_PLAN_IDS

app = typer.Typer(help="Subscriptions.", no_args_is_help=True)


@app.callback()
def billing() -> None:
    """Subscriptions."""


async def run_migrate(db: Database) -> int:
    """Rewrites `supporter_*` plan ids to `plus_*` (ADR 0004). Idempotent; returns the count."""
    changed = 0
    for old, new in LEGACY_PLAN_IDS.items():
        result = await db[SUBSCRIPTIONS].update_many({"plan_id": old}, {"$set": {"plan_id": new}})
        changed += result.modified_count
    return changed


async def _migrate() -> int:
    client = make_client(get_settings().mongodb_url)
    try:
        return await run_migrate(database_of(client))
    finally:
        await client.close()


@app.command("migrate-supporter-to-plus")
def migrate_supporter_to_plus() -> None:
    """Turn the old Supporter subscriptions into Montaro Plus (same prices, nothing else changes)."""
    typer.echo(f"{asyncio.run(_migrate())} subscriptions moved to Montaro Plus.")
