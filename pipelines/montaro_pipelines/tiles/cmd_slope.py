"""`montaro-pipelines tiles terrain`."""

from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.tiles.basemap import tiles_bucket
from montaro_pipelines.tiles.slope import ATTRIBUTION, DEM_NAME, build_slope
from montaro_pipelines.tiles.terrain import TerrainError

app = typer.Typer()


@app.command("slope")
def slope_command(
    dem: Annotated[
        Path | None, typer.Option(help="Mozaicul DEM (implicit: data/dem/copernicus-ro.vrt).")
    ] = None,
) -> None:
    """Generează tile-uri cu unghiul pantei (PNG RGBA, zoom 10–15) pentru România, ca PMTiles.

    Arată doar unghiul pantei, nu riscul de avalanșă. Cadență recomandată: la fiecare nouă
    descărcare DEM (`dem download`). Pixelii fără date rămân transparenți și sunt numărați în
    statistici (`nodata_pixels`); tile-urile fără pante de cel puțin 25° nu se scriu.
    """
    settings = get_settings()
    source = dem or settings.data_dir / "dem" / DEM_NAME
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc panta în S3.", err=True)

    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "tiles", str(source))
        try:
            result = build_slope(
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
                "layer": "slope",
                "size_bytes": result.size_bytes,
                "tiles": result.tiles,
                "tiles_per_zoom": {str(z): n for z, n in result.tiles_per_zoom.items()},
                "skipped_tiles": result.skipped_tiles,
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
