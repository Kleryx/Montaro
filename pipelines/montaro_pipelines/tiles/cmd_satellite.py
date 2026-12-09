"""`montaro-pipelines tiles satellite`."""

from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.tiles.basemap import tiles_bucket
from montaro_pipelines.tiles.satellite import (
    ATTRIBUTION,
    DEFAULT_DELAY_S,
    LICENSE,
    MAX_ZOOM,
    MIN_ZOOM,
    build_satellite,
    count_tiles,
)
from montaro_pipelines.tiles.terrain import TerrainError

app = typer.Typer()


@app.command("satellite")
def satellite_command(
    confirm_license: Annotated[
        bool,
        typer.Option(
            "--confirm-license",
            help="Un om a confirmat cu EOX licența și copierea stratului 2016 (vezi Human-todo).",
        ),
    ] = False,
    max_zoom: Annotated[
        int, typer.Option(min=MIN_ZOOM, max=MAX_ZOOM, help="Zoom-ul maxim (implicit 14).")
    ] = MAX_ZOOM,
    delay: Annotated[
        float, typer.Option(min=0.0, help="Pauza dintre cereri, în secunde.")
    ] = DEFAULT_DELAY_S,
) -> None:
    """Copiază o singură dată stratul EOX Sentinel-2 cloudless 2016 pentru România, ca PMTiles.

    Doar anul 2016 (CC BY 4.0); straturile din 2018 încoace sunt necomerciale și nu se folosesc.
    Tile-urile JPEG (zoom 5–14) se descarcă pe rând, cu pauză, într-un cache local, așa că o
    rulare întreruptă continuă de unde a rămas. Rezultatul: `data/tiles/satellite.pmtiles`.
    """
    settings = get_settings()
    typer.echo(f"{count_tiles(max_zoom=max_zoom)} tile-uri până la zoom {max_zoom}.")
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc stratul de satelit în S3.", err=True)

    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "tiles", "eox:s2cloudless_3857")
        try:
            result = build_satellite(
                settings.data_dir,
                license_confirmed=confirm_license,
                max_zoom=max_zoom,
                delay_s=delay,
                s3_client=s3_client,
                bucket=tiles_bucket(),
            )
        except TerrainError as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(exc.exit_code) from exc
        except Exception as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            raise
        finish_run(
            db,
            run_id,
            "succeeded",
            stats={
                "layer": "satellite",
                "size_bytes": result.size_bytes,
                "tiles": result.tiles,
                "tiles_per_zoom": {str(z): n for z, n in result.tiles_per_zoom.items()},
                "downloaded": result.downloaded,
                "missing": result.missing,
                "s3_key": result.s3_key,
                "attribution": ATTRIBUTION,
                "license": LICENSE,
            },
        )
    finally:
        client.close()
    typer.echo(
        f"{result.path} ({result.size_bytes} octeți, {result.tiles} tile-uri, "
        f"{result.downloaded} descărcate acum, {result.missing} lipsă la EOX)"
    )
