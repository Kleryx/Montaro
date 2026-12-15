"""`montaro-pipelines dem summit-routes`: proposed ascents to peaks, from marked trails and the DEM."""

from typing import Annotated

import montaro_api.core.models as m
import typer
from montaro_geo.dem import DemSampler  # type: ignore[import-untyped,unused-ignore]

from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.dem.profiles import dem_path
from montaro_pipelines.dem.summit_routes import generate_for_peak, popular_peaks

app = typer.Typer()


@app.command("summit-routes")
def summit_routes_command(
    peak: Annotated[list[str] | None, typer.Option(help="Numele unui vârf (se poate repeta).")] = None,
    top: Annotated[int, typer.Option(help="Altfel: primele N vârfuri după traseele care trec pe ele.")] = 30,
) -> None:
    """Propune urcări pe vârfuri, compuse din trasee marcate. Rămân de aprobat în admin."""
    path = dem_path({})
    if not path.exists():
        typer.echo(f"Eroare: lipsește DEM-ul ({path}).", err=True)
        raise typer.Exit(2)
    client = connect()
    try:
        db = database_of(client)
        if peak:
            peaks = []
            for name in peak:
                found = list(
                    db[m.POIS].find({"category": "peak", "status": "active", "name": name}).sort("ele_m", -1).limit(1)
                )
                if not found:
                    typer.echo(f"Nu găsesc vârful „{name}”.", err=True)
                peaks.extend(found)
        else:
            peaks = popular_peaks(db, top)
        with DemSampler(path) as dem:

            def sample(points):  # type: ignore[no-untyped-def]
                return [None if v != v else float(v) for v in dem.sample_many(points)]

            for doc in peaks:
                result = generate_for_peak(db, doc, sample)
                note = f" ({result.reason})" if result.reason else ""
                typer.echo(f"{doc.get('name')} {doc.get('ele_m')} m: {result.written} noi/schimbate, {result.unchanged} la fel{note}")
    finally:
        client.close()
