"""`montaro-pipelines tiles contours`."""

from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.tiles.contours import (
    ATTRIBUTION,
    OUTPUT_NAME,
    ContoursError,
    build_contours,
)
from montaro_pipelines.tiles.trails import NoTilesError

app = typer.Typer()


@app.command("contours")
def contours_command(
    dem_dir: Annotated[
        Path | None, typer.Option(help="Folderul cu tile-uri DEM (implicit: data/dem/tiles).")
    ] = None,
    workers: Annotated[
        int | None, typer.Option(help="Procese în paralel (implicit: toate core-urile).")
    ] = None,
    bbox: Annotated[
        str | None,
        typer.Option(
            help="Doar zona vest,sud,est,nord (grade), de ex. 25.33,45.30,25.62,45.53 pentru Bucegi."
        ),
    ] = None,
    fresh: Annotated[
        bool, typer.Option("--fresh", help="Șterge munca salvată și începe de la zero.")
    ] = False,
) -> None:
    """Generează curbele de nivel (la 20 m) din Copernicus DEM ca PMTiles.

    Rulează `gdal_contour` pentru fiecare tile DEM, simplifică liniile cu 5 m și înlocuiește
    atomic `data/tiles/contours.pmtiles` (scriere într-un fișier nou, apoi redenumire).
    Necesită `dem download` rulat înainte.

    Lucrează în paralel și salvează pe parcurs în `data/tiles/contours-work/`. Se poate opri
    oricând (Ctrl+C sau `kill`); aceeași comandă rulată din nou continuă de unde a rămas.
    """
    settings = get_settings()
    source = dem_dir or settings.data_dir / "dem" / "tiles"
    output = settings.data_dir / "tiles" / OUTPUT_NAME
    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "tiles", None)
        try:
            area = _parse_bbox(bbox) if bbox else None
            lines, tiles = build_contours(
                source,
                output,
                workers=workers,
                fresh=fresh,
                bbox=area,
                progress=lambda message: typer.echo(message),
            )
        except (ContoursError, NoTilesError) as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(getattr(exc, "exit_code", 1)) from exc
        finish_run(
            db,
            run_id,
            "succeeded",
            stats={
                "layer": "contours",
                "lines": lines,
                "tiles": tiles,
                "size_bytes": output.stat().st_size,
                "attribution": ATTRIBUTION,
            },
        )
    finally:
        client.close()
    typer.echo(f"{output} ({lines} curbe, {tiles} tile-uri)")


def _parse_bbox(text: str) -> tuple[float, float, float, float]:
    try:
        west, south, east, north = (float(part) for part in text.split(","))
    except ValueError as exc:
        raise ContoursError("--bbox trebuie să fie vest,sud,est,nord, de ex. 25.33,45.30,25.62,45.53") from exc
    if west >= east or south >= north:
        raise ContoursError("--bbox: vest < est și sud < nord")
    return west, south, east, north
