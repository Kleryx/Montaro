"""Command line: `python -m montaro_api.cli`, with one sub-command group per module's cli.py."""

import typer

from montaro_api import __version__
from montaro_api.core.registry import collect_cli

app = typer.Typer(name="montaro", no_args_is_help=True)


@app.callback()
def main() -> None:
    """Montaro command line."""


@app.command()
def version() -> None:
    """Print the API version."""
    typer.echo(__version__)


for _name, _sub_app in collect_cli():
    app.add_typer(_sub_app, name=_name)


if __name__ == "__main__":
    app()
