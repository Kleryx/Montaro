"""`montaro-pipelines osm report --run-id <id>`: prints the quality report of an import (#195)."""

import uuid
from typing import Annotated

import typer

from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.osm.report import RunNotFoundError, build_report

app = typer.Typer()


@app.command("report")
def report_command(
    run_id: Annotated[uuid.UUID, typer.Option("--run-id", help="Id-ul rulării de import.")],
) -> None:
    """Afișează raportul de calitate al unei rulări de import OSM."""
    client = connect()
    try:
        text = build_report(database_of(client), run_id)
    except RunNotFoundError:
        typer.echo(f"Eroare: nu există o rulare de import cu id-ul {run_id}.", err=True)
        raise typer.Exit(1) from None
    finally:
        client.close()
    typer.echo(text)
