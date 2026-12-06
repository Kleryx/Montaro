"""Command line: `python -m montaro_api.cli`, with one sub-command group per module's cli.py."""

import asyncio

import typer

from montaro_api import __version__
from montaro_api.core.config import get_settings
from montaro_api.core.db import database_of, make_client
from montaro_api.core.registry import collect_cli
from montaro_api.core.schema import ensure_schema

app = typer.Typer(name="montaro", no_args_is_help=True)
db_app = typer.Typer(help="MongoDB: collections, validators and indexes.", no_args_is_help=True)
app.add_typer(db_app, name="db")


async def _init(url: str, drop_first: bool) -> list[str]:
    client = make_client(url)
    try:
        db = database_of(client)
        if drop_first:
            await client.drop_database(db.name)
        return await ensure_schema(db)
    finally:
        await client.close()


@db_app.command("init")
def db_init() -> None:
    """Create or update collections, validators and indexes (safe to re-run)."""
    created = asyncio.run(_init(get_settings().mongodb_url, drop_first=False))
    typer.echo(f"Schema ok; new collections: {', '.join(created) or 'none'}")


@db_app.command("reset")
def db_reset() -> None:
    """Drop the database and recreate the schema. Refused in production."""
    if get_settings().montaro_env == "production":
        typer.echo("db reset is not allowed in production", err=True)
        raise typer.Exit(1)
    asyncio.run(_init(get_settings().mongodb_url, drop_first=True))
    typer.echo("Database reset")


@app.callback()
def main() -> None:
    """Montaro command line."""


@app.command()
def version() -> None:
    """Print the API version."""
    typer.echo(__version__)


for _name, _sub_app in collect_cli():
    app.add_typer(_sub_app, name=_name)


if __name__ == "__main__":
    app()
