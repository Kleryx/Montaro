"""`montaro-pipelines tiles terrain`."""

from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.tiles.basemap import tiles_bucket
from montaro_pipelines.tiles.terrain import (
    ATTRIBUTION,
    DEM_NAME,
    TerrainError,
    build_terrain,
)

app = typer.Typer()


@app.command("terrain")
def terrain_command(
    dem: Annotated[
        Path | None, typer.Option(help="Mozaicul DEM (implicit: data/dem/copernicus-ro.vrt).")
    ] = None,
) -> None:
    """Generează tile-uri de relief Terrarium (PNG, zoom 5–12) pentru România, ca PMTiles.

    Cadență recomandată: la fiecare nouă descărcare DEM (`dem download`). Pixelii fără date
    primesc altitudinea 0 și sunt numărați în statistici (`nodata_pixels`).
    """
    settings = get_settings()
    source = dem or settings.data_dir / "dem" / DEM_NAME
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc relieful în S3.", err=True)

    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "tiles", str(source))
        try:
            result = build_terrain(
                source, settings.data_dir, s3_client=s3_client, bucket=tiles_bucket()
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
                "layer": "terrain",
                "size_bytes": result.size_bytes,
                "tiles": result.tiles,
                "tiles_per_zoom": {str(z): n for z, n in result.tiles_per_zoom.items()},
                "nodata_pixels": result.nodata_pixels,
                "s3_key": result.s3_key,
                "attribution": ATTRIBUTION,
            },
        )
    finally:
        client.close()
    typer.echo(
        f"{result.path} ({result.size_bytes} octeți, {result.tiles} tile-uri, "
        f"{result.nodata_pixels} pixeli fără date)"
    )
