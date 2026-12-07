"""`montaro-pipelines tiles basemap`."""

from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.tiles.basemap import (
    ATTRIBUTION,
    PLANETILER_IMAGE,
    BasemapError,
    build_basemap,
    latest_pbf,
    tiles_bucket,
)

app = typer.Typer()


@app.command("basemap")
def basemap_command(
    pbf: Annotated[
        Path | None, typer.Option(help="Extrasul PBF (implicit: cel mai recent din data/osm/).")
    ] = None,
) -> None:
    """Generează harta de bază vectorială PMTiles pentru România cu Planetiler (OpenMapTiles).

    Cadență recomandată: lunară, după `osm download`, sau când se schimbă PBF-ul. Rularea durează
    zeci de minute și folosește până la 4 GB de memorie Java. Atribuire: © OpenMapTiles ©
    OpenStreetMap contributors.
    """
    settings = get_settings()
    try:
        source = pbf or latest_pbf(settings.data_dir / "osm")
    except BasemapError as exc:
        typer.echo(f"Eroare: {exc}", err=True)
        raise typer.Exit(exc.exit_code) from exc
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc harta în S3.", err=True)

    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "tiles", PLANETILER_IMAGE)
        try:
            result = build_basemap(
                source, settings.data_dir, s3_client=s3_client, bucket=tiles_bucket()
            )
        except BasemapError as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(exc.exit_code) from exc
        finish_run(
            db,
            run_id,
            "succeeded",
            stats={
                "layer": "basemap",
                "pbf": source.name,
                "size_bytes": result.size_bytes,
                "tiles": result.tiles,
                "s3_key": result.s3_key,
                "attribution": ATTRIBUTION,
            },
        )
    finally:
        client.close()
    typer.echo(f"{result.path} ({result.size_bytes} octeți, {result.tiles} tile-uri)")
