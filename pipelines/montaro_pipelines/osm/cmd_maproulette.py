"""`montaro-pipelines osm maproulette`: exportă problemele unei rulări ca sarcini MapRoulette."""

import uuid
from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.osm.maproulette import RunNotFoundError, collect_tasks

app = typer.Typer()


@app.command("maproulette")
def maproulette_command(
    run_id: Annotated[uuid.UUID, typer.Option("--run-id", help="Rularea de import.")],
    out: Annotated[Path, typer.Option("--out", help="Fișierul GeoJSON pe linii.")],
) -> None:
    """Exportă golurile și membrii lipsă ai traseelor ca GeoJSON pe linii pentru MapRoulette.

    Nu publică nimic și nu editează OSM: încărcarea o face un om, cu contul lui.
    © OpenStreetMap contributors.
    """
    client = connect()
    try:
        try:
            tasks = list(collect_tasks(database_of(client), run_id))
        except RunNotFoundError as exc:
            typer.echo(f"Eroare: {exc}", err=True)
            raise typer.Exit(1) from exc
    finally:
        client.close()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(f"{task.line()}\n" for task in tasks), encoding="utf-8")
    if not tasks:
        typer.echo(f"Nu sunt probleme de exportat pentru rularea {run_id}: fișierul {out} e gol.")
        return
    typer.echo(f"{len(tasks)} sarcini scrise în {out}")
