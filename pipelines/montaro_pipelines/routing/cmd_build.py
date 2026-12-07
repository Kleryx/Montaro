"""`montaro-pipelines routing build`."""

from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.routing import build as routing

app = typer.Typer()


@app.command("build")
def build_command(
    pbf: Annotated[
        Path | None, typer.Option(help="Extrasul PBF (implicit: cel mai recent din data/osm/).")
    ] = None,
) -> None:
    """Construiește graful de rutare GraphHopper pentru România.

    Exportă relieful din data/dem/copernicus-ro.vrt ca tile-uri HGT, copiază PBF-ul, rulează
    importul GraphHopper în Docker (din rădăcina repo-ului, unde e docker-compose.yml), repornește
    serviciul și așteaptă `GET /health` (cel mult 30 de minute, adresa din MONTARO_GH_URL).
    Importul durează zeci de minute. Cadență: după fiecare `osm download` sau `dem download`.
    Datele rutării: © OpenStreetMap contributors.
    """
    settings = get_settings()
    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "routing", f"file:{settings.data_dir / 'osm'}")
        try:
            result = routing.build_routing(settings.data_dir, pbf=pbf)
        except routing.RoutingBuildError as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(exc.exit_code) from exc
        except OSError as exc:
            finish_run(db, run_id, "failed", error=str(exc))
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(1) from exc
        finish_run(
            db,
            run_id,
            "succeeded",
            stats={
                "pbf": result.pbf,
                "hgt_tiles": result.hgt_tiles,
                "hgt_void_tiles": result.hgt_void_tiles,
                "seconds": result.seconds,
                "attribution": routing.ATTRIBUTION,
            },
        )
    finally:
        client.close()
    typer.echo(f"GraphHopper gata: {result.pbf}, {result.hgt_tiles} tile-uri HGT")
