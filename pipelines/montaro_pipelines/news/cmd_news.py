"""`montaro-pipelines news update`."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx
import typer
from montaro_api.modules.news.categories import categorize, search_text
from montaro_api.modules.news.duplicates import Candidate, find_duplicates
from montaro_api.modules.news.feed import FeedItem, mentions_mountains, parse_feed
from montaro_api.modules.news.schema import NEWS_ITEMS
from montaro_api.modules.news.sources import NewsSource, host_of, load_config
from pymongo.database import Database

from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.http import make_client, with_retries
from montaro_pipelines.news.logos import logos_command

app = typer.Typer()
app.command("logos")(logos_command)

KEEP_DAYS = 90  # older news items are deleted; articles of the other types stay (see below)
MAX_ITEMS_PER_FEED = 100
DUPLICATE_DAYS = 60  # the duplicates are looked for among the items of the last 60 days


def fetch_source(http: httpx.Client, source: NewsSource) -> list[FeedItem]:
    """The items of all the feeds of the source, without repeated links. A feed that fails is
    skipped while another one answers; when all fail the last error is raised."""
    items: dict[str, FeedItem] = {}
    error: Exception | None = None
    answered = 0
    for url in source.feed_urls:

        def get(url: str = url) -> httpx.Response:
            response = http.get(url)
            response.raise_for_status()
            return response

        try:
            parsed = parse_feed(with_retries(get).content)[:MAX_ITEMS_PER_FEED]
        except Exception as exc:  # noqa: BLE001 - one broken search must not stop the others
            error = exc
            continue
        answered += 1
        for item in parsed:
            items.setdefault(item.url, item)
    if answered == 0 and error is not None:
        raise error
    return list(items.values())


def mark_duplicates(db: Database[dict[str, Any]]) -> int:
    """Sets `duplicate_of` on the items that repeat a story of the last 60 days; returns how many."""
    since = datetime.now(UTC) - timedelta(days=DUPLICATE_DAYS)
    docs = list(
        db[NEWS_ITEMS].find(
            {"sort_at": {"$gte": since}},
            {"title": 1, "sort_at": 1, "publisher": 1, "summary": 1, "duplicate_of": 1},
        )
    )
    found = find_duplicates(
        Candidate(
            id=d["_id"],
            title=d["title"],
            sort_at=d["sort_at"].replace(tzinfo=UTC) if d["sort_at"].tzinfo is None else d["sort_at"],
            from_aggregator=bool(d.get("publisher")),
            has_summary=bool(d.get("summary")),
        )
        for d in docs
    )
    for d in docs:
        target = found.get(d["_id"])
        if d.get("duplicate_of") != target:
            db[NEWS_ITEMS].update_one({"_id": d["_id"]}, {"$set": {"duplicate_of": target}})
    return len(found)


def store_items(db: Database[dict[str, Any]], source: NewsSource, items: list[FeedItem]) -> int:
    """Upserts the items by link; returns how many were new. Only metadata is stored."""
    now = datetime.now(UTC)
    new = 0
    for item in items:
        changes: dict[str, Any] = {
            "source_id": source.id,
            "title": item.title,
            "summary": item.summary,
            "publisher": item.publisher,
            "publisher_url": item.publisher_url,
            # the site that wrote it: the original one for an aggregator, else the source's own
            "site": (
                (host_of(item.publisher_url) if item.publisher_url else None)
                if item.publisher
                else host_of(source.homepage)
            ),
            "category": categorize(item.title, item.summary),
            "search": search_text(item.title, item.summary),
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
    de blog, Salvamont și ghizi nu se învechesc și rămân. La final marchează duplicatele (aceeași
    știre la mai multe surse), care nu mai apar în listă. Cadență: la 30 de minute.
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
            if source.blocked_publishers:
                # by the site's address, or by the name when Google gives no address ("Fanatik.ro")
                items = [
                    i
                    for i in items
                    if host_of(i.publisher_url or "") not in source.blocked_publishers
                    and (i.publisher or "").strip().lower() not in source.blocked_publishers
                ]
            if source.filter:
                items = [i for i in items if mentions_mountains(i, config.keywords)]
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
        typer.echo(f"{mark_duplicates(db)} duplicate ascunse (aceeași știre din altă sursă)")
    finally:
        http.close()
        client.close()
    if failed == len(sources):
        typer.echo("Eroare: nicio sursă nu a putut fi citită.", err=True)
        raise typer.Exit(1)
