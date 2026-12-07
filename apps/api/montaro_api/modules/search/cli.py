"""`python -m montaro_api.cli search refresh`: rebuild the search index after an import."""

import asyncio

import typer

from montaro_api.core.config import get_settings
from montaro_api.core.db import database_of, make_client
from montaro_api.modules.search.service import search_refresh

app = typer.Typer(help="Search index.", no_args_is_help=True)


async def _refresh(url: str) -> int:
    client = make_client(url)
    try:
        return await search_refresh(database_of(client))
    finally:
        await client.close()


@app.command("refresh")
def refresh() -> None:
    """Rebuild search_documents from active trails, places and areas."""
    count = asyncio.run(_refresh(get_settings().mongodb_url))
    typer.echo(f"Search index refreshed: {count} texts")
