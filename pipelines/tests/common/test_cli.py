"""Command discovery for `montaro-pipelines`."""

import sys
import textwrap
from collections.abc import Iterator
from pathlib import Path
from types import ModuleType

import pytest
from montaro_pipelines.cli import app, build_app, discover_command_modules
from typer.testing import CliRunner


def test_help_lists_osm_download() -> None:
    runner = CliRunner()
    root = runner.invoke(app, ["--help"])
    assert root.exit_code == 0
    assert "osm" in root.output
    osm = runner.invoke(app, ["osm", "--help"])
    assert osm.exit_code == 0
    assert "download" in osm.output


@pytest.fixture
def fake_package(tmp_path: Path) -> Iterator[ModuleType]:
    root = tmp_path / "fake_pipelines_pkg"
    (root / "dem").mkdir(parents=True)
    (root / "__init__.py").write_text("")
    (root / "dem" / "__init__.py").write_text("")
    command = """
        import typer
        app = typer.Typer()

        @app.command("{name}")
        def run() -> None:
            typer.echo("{name} ok")
    """
    (root / "dem" / "cmd_fetch.py").write_text(textwrap.dedent(command.format(name="fetch")))
    (root / "dem" / "cmd_hillshade.py").write_text(
        textwrap.dedent(command.format(name="hillshade"))
    )
    (root / "cmd_status.py").write_text(textwrap.dedent(command.format(name="status")))
    (root / "dem" / "helpers.py").write_text("raise RuntimeError('not a command module')\n")
    sys.path.insert(0, str(tmp_path))
    try:
        import fake_pipelines_pkg

        yield fake_pipelines_pkg
    finally:
        sys.path.remove(str(tmp_path))
        for key in [k for k in sys.modules if k.startswith("fake_pipelines_pkg")]:
            del sys.modules[key]


def test_discovers_groups_and_root_commands(fake_package: ModuleType) -> None:
    found = [
        (group, module.__name__.rsplit(".", 1)[-1])
        for group, module in discover_command_modules(fake_package)
    ]
    assert found == [(None, "cmd_status"), ("dem", "cmd_fetch"), ("dem", "cmd_hillshade")]
    cli = build_app(fake_package)
    runner = CliRunner()
    assert runner.invoke(cli, ["status"]).output.strip() == "status ok"
    assert runner.invoke(cli, ["dem", "fetch"]).output.strip() == "fetch ok"
    assert runner.invoke(cli, ["dem", "hillshade"]).output.strip() == "hillshade ok"
