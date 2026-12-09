"""`montaro-pipelines transit import --file <xml> --operator <name>` (issue #196)."""

import hashlib
import json
from pathlib import Path
from typing import Annotated

import typer

from montaro_pipelines.common.db import connect, database_of
from montaro_pipelines.common.runs import finish_run, start_run
from montaro_pipelines.transit.importer import import_timetable
from montaro_pipelines.transit.parser import TransitFormatError, parse_file

app = typer.Typer()


def _checksum(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


@app.command("import")
def import_command(
    file: Annotated[Path, typer.Option(help="Fișierul XML al mersului.", exists=True, dir_okay=False)],
    operator: Annotated[
        str, typer.Option(help="Numele operatorului; datele lui sunt înlocuite atomic.")
    ],
) -> None:
    """Importă mersul trenurilor (XML oficial) și leagă stațiile de trasee."""
    try:
        timetable = parse_file(file)
    except TransitFormatError as error:
        typer.echo(f"Eroare: fișierul nu respectă formatul: {error}", err=True)
        raise typer.Exit(1) from error
    client = connect()
    try:
        db = database_of(client)
        run_id = start_run(db, "transit", source_url=file.name)
        try:
            stats = import_timetable(db, run_id, timetable, operator)
        except Exception as error:
            finish_run(db, run_id, "failed", error=str(error))
            raise
        finish_run(
            db,
            run_id,
            "succeeded",
            stats=stats,
            source_date=timetable.export_date,
            source_checksum=_checksum(file),
        )
    finally:
        client.close()
    typer.echo(json.dumps(stats, indent=2, ensure_ascii=False))
    typer.echo(f"Rularea {run_id}: succeeded")
