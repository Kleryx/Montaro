"""`montaro-pipelines tiles satellite`."""

from enum import StrEnum
from typing import Annotated, Any

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.tiles import satellite as eox
from montaro_pipelines.tiles import sentinel2
from montaro_pipelines.tiles.basemap import tiles_bucket
from montaro_pipelines.tiles.terrain import TerrainError

app = typer.Typer()


class Source(StrEnum):
    eox = "eox"
    sentinel2 = "sentinel2"


def _parse_bbox(text: str) -> tuple[float, float, float, float]:
    try:
        west, south, east, north = (float(part) for part in text.split(","))
    except ValueError as exc:
        raise typer.BadParameter(
            "--bbox trebuie să fie vest,sud,est,nord, de ex. 25.33,45.30,25.62,45.53"
        ) from exc
    if west >= east or south >= north:
        raise typer.BadParameter("--bbox: vest < est și sud < nord")
    return west, south, east, north


@app.command("satellite")
def satellite_command(
    source: Annotated[
        Source,
        typer.Option(
            help="sentinel2: mozaicul nostru din Copernicus Sentinel-2 (#644); "
            "eox: copia stratului EOX 2016 (#643)."
        ),
    ] = Source.sentinel2,
    year: Annotated[
        int | None,
        typer.Option(
            min=2017, help="sentinel2: anul scenelor de vară (implicit: ultima vară încheiată)."
        ),
    ] = None,
    bbox: Annotated[
        str | None,
        typer.Option(
            help="sentinel2: doar zona vest,sud,est,nord (grade), "
            "de ex. 25.33,45.30,25.62,45.53 pentru Bucegi."
        ),
    ] = None,
    max_cloud: Annotated[
        float,
        typer.Option(min=0.0, max=100.0, help="sentinel2: nori maximi pe scenă, în procente."),
    ] = sentinel2.DEFAULT_MAX_CLOUD,
    workers: Annotated[
        int | None,
        typer.Option(min=1, help="sentinel2: zone lucrate în paralel (implicit: min(8, core-uri))."),
    ] = None,
    fresh: Annotated[
        bool,
        typer.Option("--fresh", help="sentinel2: șterge munca salvată pentru an și reia de la zero."),
    ] = False,
    confirm_license: Annotated[
        bool,
        typer.Option(
            "--confirm-license",
            help="eox: un om a confirmat cu EOX licența și copierea stratului 2016 (vezi Human-todo).",
        ),
    ] = False,
    max_zoom: Annotated[
        int,
        typer.Option(min=eox.MIN_ZOOM, max=eox.MAX_ZOOM, help="eox: zoom-ul maxim (implicit 14)."),
    ] = eox.MAX_ZOOM,
    delay: Annotated[
        float, typer.Option(min=0.0, help="eox: pauza dintre cereri, în secunde.")
    ] = eox.DEFAULT_DELAY_S,
) -> None:
    """Harta de satelit pentru România, ca `data/tiles/satellite.pmtiles` (JPEG, zoom 5–14).

    `--source sentinel2` (implicit): mozaic fără nori din scenele Copernicus Sentinel-2 L2A de
    vară ale anului ales, citite din colecția publică de pe AWS. Se poate rula pe bucăți
    (`--bbox`); munca se salvează în `data/tiles/sentinel2-work/<an>/`, iar o rulare oprită
    continuă de unde a rămas.

    `--source eox`: copia unică a stratului EOX Sentinel-2 cloudless 2016 (CC BY 4.0), doar cu
    `--confirm-license`.
    """
    settings = get_settings()
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc stratul de satelit în S3.", err=True)

    stats: dict[str, Any]
    chosen_year = year or sentinel2.default_year()
    area = _parse_bbox(bbox) if bbox else None
    client = connect()
    try:
        db = database_of(client)
        label = (
            f"sentinel2:{chosen_year}" if source is Source.sentinel2 else "eox:s2cloudless_3857"
        )
        run_id = start_run(db, "tiles", label)
        try:
            if source is Source.sentinel2:
                mosaic = sentinel2.build_mosaic(
                    settings.data_dir,
                    chosen_year,
                    bbox=area,
                    max_cloud=max_cloud,
                    fresh=fresh,
                    workers=workers,
                    s3_client=s3_client,
                    bucket=tiles_bucket(),
                    progress=typer.echo,
                )
                path, size, tiles = mosaic.path, mosaic.size_bytes, mosaic.tiles
                stats = {
                    "layer": "satellite",
                    "source": "sentinel2",
                    "year": chosen_year,
                    "bbox": list(area) if area else None,
                    "size_bytes": mosaic.size_bytes,
                    "tiles": mosaic.tiles,
                    "tiles_per_zoom": {str(z): n for z, n in mosaic.tiles_per_zoom.items()},
                    "rendered": mosaic.rendered,
                    "empty": mosaic.empty,
                    "scenes": mosaic.scenes,
                    "s3_key": mosaic.s3_key,
                    "attribution": sentinel2.attribution_for(chosen_year),
                }
            else:
                typer.echo(
                    f"{eox.count_tiles(max_zoom=max_zoom)} tile-uri până la zoom {max_zoom}."
                )
                copy = eox.build_satellite(
                    settings.data_dir,
                    license_confirmed=confirm_license,
                    max_zoom=max_zoom,
                    delay_s=delay,
                    s3_client=s3_client,
                    bucket=tiles_bucket(),
                )
                path, size, tiles = copy.path, copy.size_bytes, copy.tiles
                stats = {
                    "layer": "satellite",
                    "source": "eox",
                    "size_bytes": copy.size_bytes,
                    "tiles": copy.tiles,
                    "tiles_per_zoom": {str(z): n for z, n in copy.tiles_per_zoom.items()},
                    "downloaded": copy.downloaded,
                    "missing": copy.missing,
                    "s3_key": copy.s3_key,
                    "attribution": eox.ATTRIBUTION,
                    "license": eox.LICENSE,
                }
        except (TerrainError, ValueError) as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(getattr(exc, "exit_code", 1)) from exc
        except Exception as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            raise
        finish_run(db, run_id, "succeeded", stats=stats)
    finally:
        client.close()
    typer.echo(f"{path} ({size} octeți, {tiles} tile-uri)")
