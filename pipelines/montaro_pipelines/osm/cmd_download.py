"""`montaro-pipelines osm download`."""

from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.http import make_client
from montaro_pipelines.osm.download import DEFAULT_URL, DownloadError, download

app = typer.Typer()


@app.command("download")
def download_command(
    url: Annotated[str, typer.Option(help="URL-ul extrasului PBF.")] = DEFAULT_URL,
    dest: Annotated[Path, typer.Option(help="Folderul de destinație.")] = Path("data/osm"),
) -> None:
    """Descarcă extrasul OSM al României (cu verificare MD5 și cache în S3)."""
    settings = get_settings()
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: descarc fără cache partajat.", err=True)
    try:
        with make_client() as http:
            result = download(
                url, dest, http=http, s3_client=s3_client, bucket=settings.s3_bucket_data
            )
    except DownloadError as exc:
        typer.echo(f"Eroare: {exc}", err=True)
        raise typer.Exit(exc.exit_code) from exc
    typer.echo(f"{result.path} ({result.source}, md5 {result.md5})")
