"""`python -m montaro_api.cli photos cleanup`: the nightly cleanup, on demand."""

import asyncio

import typer

from montaro_api.core.db import database_of, get_client
from montaro_api.modules.photos.cleanup import run_cleanup

app = typer.Typer(help="Photos.", no_args_is_help=True)


@app.command("cleanup")
def cleanup() -> None:
    """Delete the files of rejected photos and orphans from the media bucket, and print what the
    bucket holds. Exits with an error when a deletion failed."""

    async def run() -> None:
        report = await run_cleanup(database_of(get_client()))
        typer.echo(
            f"objects={report.objects} bytes={report.bytes} "
            f"rejected_deleted={report.rejected_deleted} "
            f"orphan_photos_deleted={report.orphan_photos_deleted} "
            f"orphan_uploads_deleted={report.orphan_uploads_deleted}"
        )

    try:
        asyncio.run(run())
    except Exception as exc:
        typer.echo(f"Photo cleanup failed: {exc}", err=True)
        raise typer.Exit(1) from exc
