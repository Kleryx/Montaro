"""`montaro-pipelines run-weekly`: reimportul săptămânal complet (issue #227)."""

import os

import typer

from montaro_pipelines.common.config import get_settings
from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.orchestrate import ALREADY_RUNNING, run_weekly

app = typer.Typer()


@app.command("run-weekly")
def run_weekly_command() -> None:
    """Descarcă extrasul, importă, reîmprospătează căutarea, publică versiunea datelor, rutarea.

    Un singur import o dată (lock în MongoDB); la eșec oprește restul, trimite e-mail la
    `MONTARO_OPS_EMAIL` și iese cu cod nenul. Nu reimportă relieful.
    """
    client = connect()
    try:
        result = run_weekly(
            database_of(client),
            get_settings().data_dir,
            ops_email=os.environ.get("MONTARO_OPS_EMAIL") or None,
        )
    finally:
        client.close()
    if result.locked:
        typer.echo(ALREADY_RUNNING)
        raise typer.Exit(0)
    for step, line in result.report.items():
        typer.echo(f"{step}: {line}")
    if not result.ok:
        typer.echo(f"Eroare la „{result.failed_step}”: {result.error}", err=True)
        raise typer.Exit(1)
    typer.echo("Reimportul săptămânal s-a terminat.")
