"""`montaro-pipelines tiles weather`."""

from typing import Annotated

import typer

from montaro_pipelines.common import s3 as s3_store
from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.tiles.basemap import tiles_bucket
from montaro_pipelines.tiles.weather import ATTRIBUTION, BASE_URL, WeatherError, build_weather

app = typer.Typer()


@app.command("weather")
def weather_command(
    force: Annotated[
        bool, typer.Option(help="Generează din nou chiar dacă rularea e deja publicată.")
    ] = False,
) -> None:
    """Straturi de vreme din prognoza deschisă ECMWF (IFS 0,25°), ca PMTiles, pentru România.

    Ia ultima rulare ECMWF completă și citește pe bucăți (HTTP range) doar temperatura la 2 m,
    vântul la 10 m, precipitațiile și nebulozitatea, pentru următoarele 48 de ore, din 3 în 3 ore.
    Scrie câte un PMTiles pe strat și oră în `data/tiles/weather/`, plus `weather-index.json`.
    Cu S3 configurat, le urcă în `weather/` din bucket-ul de tile-uri (indexul ultimul) și șterge
    fișierele mai vechi de rularea anterioară. Cadență recomandată: la 6 ore, după fiecare rulare.
    """
    settings = get_settings()
    try:
        s3_client = s3_store.make_client(settings)
    except s3_store.StorageNotConfiguredError:
        s3_client = None
        typer.echo("S3 nu e configurat: nu încarc vremea în S3.", err=True)

    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "tiles", BASE_URL)
        try:
            result = build_weather(
                settings.data_dir,
                s3_client=s3_client,
                bucket=tiles_bucket(),
                force=force,
                progress=lambda step: typer.echo(f"vreme {step}", err=True),
            )
        except WeatherError as exc:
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
                "layer": "weather",
                "forecast_run": result.run.isoformat(),
                "skipped": result.skipped,
                "files": result.files,
                "size_bytes": result.size_bytes,
                "tiles": result.tiles,
                "s3_keys": len(result.s3_keys),
                "deleted_keys": len(result.deleted_keys),
                "attribution": ATTRIBUTION,
            },
        )
    finally:
        client.close()
    if result.skipped:
        typer.echo(f"Rularea {result.run:%Y-%m-%d %H}Z e deja publicată (folosește --force).")
        return
    typer.echo(
        f"{result.index_path}: rularea {result.run:%Y-%m-%d %H}Z, {result.files} fișiere, "
        f"{result.tiles} tile-uri, {result.size_bytes} octeți; "
        f"{len(result.deleted_keys)} fișiere vechi șterse din S3"
    )
