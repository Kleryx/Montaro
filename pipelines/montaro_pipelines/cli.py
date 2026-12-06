"""`montaro-pipelines`: commands discovered from every `cmd_*.py` module.

A `cmd_*.py` in a subpackage (osm, dem, tiles, transit, routing) joins that subpackage's command
group; one at the package root adds its commands at the top level.
"""

import importlib
import pkgutil
from types import ModuleType

import typer

import montaro_pipelines
from montaro_pipelines.common.log import configure_logging

PACKAGE = "montaro_pipelines"


def discover_command_modules(
    package: ModuleType = montaro_pipelines,
) -> list[tuple[str | None, ModuleType]]:
    """(group, module) for every cmd_*.py, sorted; group is None for root-level modules."""
    found: list[tuple[str | None, ModuleType]] = []
    for info in sorted(
        pkgutil.walk_packages(package.__path__, f"{package.__name__}."), key=lambda i: i.name
    ):
        parts = info.name.split(".")
        if not parts[-1].startswith("cmd_") or info.ispkg:
            continue
        group = parts[-2] if len(parts) > 2 else None
        found.append((group, importlib.import_module(info.name)))
    return found


def build_app(package: ModuleType = montaro_pipelines) -> typer.Typer:
    app = typer.Typer(name="montaro-pipelines", no_args_is_help=True)

    @app.callback()
    def main() -> None:
        """Montaro data pipelines."""
        configure_logging()

    groups: dict[str, typer.Typer] = {}
    for group, module in discover_command_modules(package):
        sub = getattr(module, "app", None)
        if not isinstance(sub, typer.Typer):
            raise TypeError(f"{module.__name__} must export `app: typer.Typer`")
        if group is None:
            app.add_typer(sub)
            continue
        if group not in groups:
            groups[group] = typer.Typer(no_args_is_help=True, help=f"Comenzi {group}.")
            app.add_typer(groups[group], name=group)
        groups[group].add_typer(sub)
    return app


app = build_app()
