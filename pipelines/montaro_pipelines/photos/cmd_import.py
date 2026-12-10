"""`montaro-pipelines photos import`."""

from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.http import make_client
from montaro_pipelines.photos.config import get_import_settings
from montaro_pipelines.photos.coverage import render
from montaro_pipelines.photos.importer import Importer, MediaStore, StoreError
from montaro_pipelines.photos.sources import SOURCE_NAMES, Source, make_sources
from montaro_pipelines.photos.targets import AreaNotFoundError, find_scope

app = typer.Typer()


def _say(message: str) -> None:
    typer.echo(message, err=True)


@app.command("import")
def import_command(
    source: Annotated[
        list[str] | None,
        typer.Option(help=f"Sursa: {', '.join(SOURCE_NAMES)}. Se poate repeta (implicit: toate)."),
    ] = None,
    area: Annotated[
        str | None,
        typer.Option(help="Doar o arie protejată sau un masiv, după nume (de ex. Bucegi)."),
    ] = None,
    dry_run: Annotated[
        bool,
        typer.Option(
            "--dry-run", help="Doar raportul de acoperire: nu descarcă poze, nu scrie nimic."
        ),
    ] = False,
) -> None:
    """Importă poze cu licență liberă (CC0, domeniu public, CC BY, CC BY-SA) cu coordonate reale.

    Pozele se caută în jurul traseelor (cel mult 300 m de linie), al locurilor (vârfuri, lacuri,
    cascade, peșteri, cabane, refugii, belvedere, șei) și în interiorul zonelor, doar prin API-urile
    oficiale. Se leagă de un traseu, loc sau zonă numai prin coordonatele lor; ce nu se potrivește
    se ignoră. Pozele noi intră la moderare (`pending_review`). Poate fi reluată: o poză deja
    importată se sare. Cheile vin din `FLICKR_API_KEY` și `MAPILLARY_ACCESS_TOKEN`; fără ele,
    sursa respectivă e sărită cu un mesaj. Detalii: docs/operare/poze.md.
    """
    names = list(dict.fromkeys(source or SOURCE_NAMES))
    unknown = [n for n in names if n not in SOURCE_NAMES]
    if unknown:
        _say(f"Sursă necunoscută: {', '.join(unknown)}. Alege din: {', '.join(SOURCE_NAMES)}.")
        raise typer.Exit(2)

    settings = get_import_settings()
    http = make_client()
    sources = make_sources(names, settings, http)
    usable: list[Source] = []
    for item in sources:
        reason = item.unavailable_reason()
        if reason:
            _say(f"Sar peste sursa {item.name}: {reason}.")
        else:
            usable.append(item)
    if not usable:
        _say("Nicio sursă nu poate rula. Nu s-a importat nimic.")
        raise typer.Exit(1)

    store: MediaStore | None = None
    if not dry_run:
        try:
            store = MediaStore(s3_store.make_client(), settings.bucket_media)
        except s3_store.StorageNotConfiguredError as exc:
            _say(f"Stocarea nu e configurată: {exc}. Rulează cu --dry-run sau setează S3_*.")
            raise typer.Exit(1) from exc

    client = connect()
    try:
        db = database_of(client)
        try:
            scope = find_scope(db, area)
        except AreaNotFoundError as exc:
            _say(str(exc))
            raise typer.Exit(2) from exc
        importer = Importer(db, scope, dry_run=dry_run, store=store, http=http, log=_say)
        failed = False
        try:
            importer.run(usable)
        except StoreError as exc:
            _say(f"Eroare de stocare, import oprit: {exc}")
            failed = True
        stats = importer.stats
        if dry_run:
            typer.echo(render(importer.coverage, db, scope))
        typer.echo("")
        typer.echo(
            f"Găsite: {stats.found}; fără potrivire: {stats.unmatched}; "
            f"deja importate: {stats.already_imported}; importate acum: {stats.imported}"
        )
        for reason, count in sorted(stats.skipped.items()):
            typer.echo(f"  sărite ({reason}): {count}")
        for warning in stats.warnings:
            _say(f"Atenție: {warning}")
        for name, why in stats.disabled_sources.items():
            _say(f"Sursa {name} {why}")
        for name, errors in stats.source_errors.items():
            _say(f"Sursa {name}: {len(errors)} erori de căutare (ultima: {errors[-1]})")
        if failed or stats.source_errors:
            raise typer.Exit(1)
    finally:
        client.close()
        http.close()
