"""`montaro-pipelines dem download`."""

from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.http import make_client
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.dem.download import DemDownloadError, download_tiles
from montaro_pipelines.dem.tiles import BASE_URL, InvalidBboxError, parse_bbox, tiles_for_bbox
from montaro_pipelines.dem.vrt import VrtError, build_vrt

app = typer.Typer()

DEFAULT_BBOX = "20.0,43.5,30.0,48.5"


@app.command("download")
def download_command(
    bbox: Annotated[str, typer.Option(help="min_lon,min_lat,max_lon,max_lat")] = DEFAULT_BBOX,
    dest: Annotated[Path, typer.Option(help="Folderul DEM.")] = Path("data/dem"),
) -> None:
    """Descarcă tile-urile Copernicus DEM GLO-30 și scrie mozaicul VRT."""
    settings = get_settings()
    try:
        tiles = tiles_for_bbox(*parse_bbox(bbox))
    except InvalidBboxError as exc:
        typer.echo(f"Eroare: {exc}", err=True)
        raise typer.Exit(2) from exc
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc tile-urile în S3.", err=True)

    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "dem", BASE_URL)
        try:
            with make_client() as http:
                summary = download_tiles(
                    tiles,
                    dest / "tiles",
                    http=http,
                    s3_client=s3_client,
                    bucket=settings.s3_bucket_data,
                )
            vrt = build_vrt(summary.paths, dest / "copernicus-ro.vrt")
        except (DemDownloadError, VrtError) as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(1) from exc
        stats = {
            "tiles_requested": len(tiles),
            "tiles_downloaded": len(summary.downloaded),
            "tiles_reused": len(summary.reused),
            "tiles_missing": len(summary.missing),
        }
        finish_run(db, run_id, "succeeded", stats=stats)
    finally:
        client.close()
    typer.echo(
        f"{vrt} ({stats['tiles_downloaded']} noi, {stats['tiles_reused']} existente, "
        f"{stats['tiles_missing']} lipsă)"
    )
