"""`montaro-pipelines news update`."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx
import typer
from montaro_api.modules.news.categories import categorize
from montaro_api.modules.news.feed import FeedItem, mentions_mountains, parse_feed
from montaro_api.modules.news.schema import NEWS_ITEMS
from montaro_api.modules.news.sources import NewsSource, load_config
from pymongo.database import Database

from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.http import make_client, with_retries

app = typer.Typer()

KEEP_DAYS = 90  # older news items are deleted; articles of the other types stay (see below)
MAX_ITEMS_PER_SOURCE = 100


def fetch_source(http: httpx.Client, source: NewsSource) -> list[FeedItem]:
    def get() -> httpx.Response:
        response = http.get(source.feed_url)
        response.raise_for_status()
        return response

    return parse_feed(with_retries(get).content)


def store_items(db: Database[dict[str, Any]], source: NewsSource, items: list[FeedItem]) -> int:
    """Upserts the items by link; returns how many were new. Only metadata is stored."""
    now = datetime.now(UTC)
    new = 0
    for item in items:
        changes: dict[str, Any] = {
            "source_id": source.id,
            "title": item.title,
            "summary": item.summary,
            "category": categorize(item.title, item.summary),
            "published_at": item.published_at,
            "fetched_at": now,
        }
        on_insert: dict[str, Any] = {"_id": uuid.uuid4(), "url": item.url}
        if item.published_at is not None:
            changes["sort_at"] = item.published_at
        else:
            on_insert["sort_at"] = now
        result = db[NEWS_ITEMS].update_one(
            {"url": item.url}, {"$set": changes, "$setOnInsert": on_insert}, upsert=True
        )
        new += 1 if result.upserted_id is not None else 0
    return new


@app.command("update")
def update_command(
    source_id: Annotated[
        str | None, typer.Option("--source", help="Doar sursa cu acest id din sources.json.")
    ] = None,
) -> None:
    """Adună știrile despre munți din sursele publice RSS/Atom din `news/sources.json`.

    Păstrează doar titlul, linkul, data și rezumatul oferit de flux; nu copiază textul
    articolelor. Fluxurile generale (`filter: true`) păstrează doar elementele care pomenesc
    munții. O sursă care nu răspunde e raportată și sărită; dacă nicio sursă nu răspunde,
    comanda iese cu cod 1. Șterge știrile (tipul `news`) mai vechi de 90 de zile; articolele
    de blog, Salvamont și ghizi nu se învechesc și rămân. Cadență: la 30 de minute.
    """
    config = load_config()
    sources = [s for s in config.sources if source_id in (None, s.id)]
    if not sources:
        typer.echo(f"Eroare: nicio sursă „{source_id}” în configurare.", err=True)
        raise typer.Exit(2)
    client = connect()
    http = make_client()
    failed = 0
    try:
        db = database_of(client)
        for source in sources:
            try:
                items = fetch_source(http, source)
            except Exception as exc:  # one broken feed must not stop the others
                failed += 1
                typer.echo(f"{source.id}: eroare, sursa e sărită ({type(exc).__name__}: {exc})", err=True)
                continue
            total = len(items)
            if source.filter:
                items = [i for i in items if mentions_mountains(i, config.keywords)]
            items = items[:MAX_ITEMS_PER_SOURCE]
            new = store_items(db, source, items)
            typer.echo(f"{source.id}: {total} în flux, {len(items)} păstrate, {new} noi")
        news_ids = [s.id for s in config.sources if s.type == "news"]
        deleted = db[NEWS_ITEMS].delete_many(
            {
                "source_id": {"$in": news_ids},
                "sort_at": {"$lt": datetime.now(UTC) - timedelta(days=KEEP_DAYS)},
            }
        )
        typer.echo(f"{deleted.deleted_count} știri vechi șterse")
    finally:
        http.close()
        client.close()
    if failed == len(sources):
        typer.echo("Eroare: nicio sursă nu a putut fi citită.", err=True)
        raise typer.Exit(1)
