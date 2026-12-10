"""`montaro-pipelines snow update`."""

import shutil
from pathlib import Path
from typing import Annotated, Any

import httpx
import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.http import make_client
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.snow import source
from montaro_pipelines.snow.build import (
    ATTRIBUTION,
    DEFAULT_MIN_ELEVATION_M,
    WORK_DIR,
    ImageTooCloudyError,
    SnowBuildResult,
    build_snow,
    published_day,
)
from montaro_pipelines.tiles.basemap import tiles_bucket
from montaro_pipelines.tiles.terrain import DEM_NAME

app = typer.Typer()

MAX_DAYS_TRIED = 5  # newest image days tried before giving up


@app.command("update")
def update_command(
    force: Annotated[
        bool, typer.Option(help="Generează din nou chiar dacă data imaginii e deja publicată.")
    ] = False,
    min_elevation: Annotated[
        float,
        typer.Option(min=0.0, help="Doar zonele de la altitudinea asta în sus (metri, din DEM)."),
    ] = DEFAULT_MIN_ELEVATION_M,
    no_dem: Annotated[
        bool,
        typer.Option("--no-dem", help="Fără decuparea la munți: tot ce acoperă imaginile."),
    ] = False,
) -> None:
    """Stratul „Zăpadă”: ultima imagine bună Copernicus HR-S&I (zăpadă din satelit), ca PMTiles.

    Caută produsele ultimelor zile pentru România, ia cea mai nouă zi cu destul teren senin,
    decupează la munți (DEM) și scrie `data/tiles/snow/snow-<AAAALLZZ>.pmtiles` plus
    `snow-index.json` (data imaginii, legenda, atribuirea). Norii și golurile rămân
    „necunoscut” (hașurate): nu se interpolează. Cu S3 configurat, urcă în `snow/` din
    bucket-ul de tile-uri (indexul ultimul) și șterge fișierele mai vechi de ziua anterioară.
    Are nevoie de un cont CDSE: `CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET` și
    `MONTARO_SNOW_COLLECTION`; fără ele iese cu eroare și cod 4. Cadență recomandată: zilnic.
    """
    try:
        config = source.read_config()
    except source.SnowNotConfiguredError as exc:
        typer.echo(f"Eroare: {exc}", err=True)
        raise typer.Exit(exc.exit_code) from exc

    settings = get_settings()
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc zăpada în S3.", err=True)
    bucket = tiles_bucket()
    work = settings.data_dir / "tiles" / WORK_DIR
    dem_path = None if no_dem else settings.data_dir / "dem" / DEM_NAME

    client = connect()
    http = make_client()
    try:
        db = database_of(client)
        run_id = start_run(db, "tiles", config.stac_url)
        try:
            result = _update(http, config, work, dem_path, min_elevation, force, s3_client, bucket)
        except source.SnowError as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(exc.exit_code) from exc
        except Exception as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            raise
        stats: dict[str, object] = {"layer": "snow", "attribution": ATTRIBUTION}
        if result is None:
            stats["skipped"] = True
        else:
            stats |= {
                "image_date": result.day.isoformat(),
                "known_share": round(result.known_share, 3),
                "tiles": result.tiles,
                "size_bytes": result.size_bytes,
                "s3_keys": len(result.s3_keys),
                "deleted_keys": len(result.deleted_keys),
            }
        finish_run(db, run_id, "succeeded", stats=stats)
    finally:
        http.close()
        client.close()
    if result is None:
        typer.echo("Imaginea cea mai nouă e deja publicată (folosește --force).")
        return
    typer.echo(
        f"{result.index_path}: imaginea din {result.day.isoformat()}, "
        f"{result.known_share:.0%} teren senin, {result.tiles} tile-uri, "
        f"{result.size_bytes} octeți; {len(result.deleted_keys)} fișiere vechi șterse din S3"
    )


def _update(
    http: httpx.Client,
    config: source.SnowSourceConfig,
    work: Path,
    dem_path: Path | None,
    min_elevation: float,
    force: bool,
    s3_client: Any | None,
    bucket: str,
) -> SnowBuildResult | None:
    """The newest usable image day, built and published; `None` when it is already published."""
    token = source.fetch_token(http, config)
    days = source.group_by_date(source.search_products(http, config))
    if not days:
        raise source.NoUsableImageError("CDSE nu are produse de zăpadă în ultimele zile")
    published = published_day(s3_client, bucket, work)
    for day, products in days[:MAX_DAYS_TRIED]:
        if not force and day.isoformat() == published:
            return None  # nothing newer is usable: the published day is still the best
        downloads = work / "downloads" / f"{day:%Y%m%d}"
        try:
            paths = [
                source.download_product(http, token, product, downloads) for product in products
            ]
            return build_snow(
                day,
                [product.id for product in products],
                paths,
                work.parent.parent,
                dem_path=dem_path,
                min_elevation=min_elevation,
                s3_client=s3_client,
                bucket=bucket,
                progress=lambda step: typer.echo(f"zăpadă {day.isoformat()} {step}", err=True),
            )
        except ImageTooCloudyError as exc:
            typer.echo(f"{exc}; încerc ziua dinainte.", err=True)
        finally:
            shutil.rmtree(downloads, ignore_errors=True)
    raise source.NoUsableImageError(
        f"nicio imagine din ultimele {MAX_DAYS_TRIED} zile cu imagini nu are destul teren senin"
    )
