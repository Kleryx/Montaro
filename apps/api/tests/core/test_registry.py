"""Discovery of module extension files."""

import sys
import textwrap
from collections.abc import Iterator
from pathlib import Path

import pytest
from montaro_api.core import registry

FILES = {
    "alpha/jobs.py": """
        async def sync_alpha(ctx): return 1
        JOBS = [sync_alpha]
        CRON_JOBS = ["cron-alpha"]
    """,
    "alpha/cli.py": """
        import typer
        app = typer.Typer()
    """,
    "alpha/export.py": """
        async def export_user_data(session, user_id): return {"alpha": []}
    """,
    "beta/delete.py": """
        async def delete_user_data(session, user_id): return None
    """,
    "beta/moderation.py": """
        async def hide(item_id): return None
        HANDLERS = {"beta_comment": hide}
    """,
}


@pytest.fixture
def package(tmp_path: Path) -> Iterator[str]:
    root = tmp_path / "reg_modules_pkg"
    for name in ("alpha", "beta", "gamma"):
        (root / name).mkdir(parents=True)
        (root / name / "__init__.py").write_text("")
    (root / "__init__.py").write_text("")
    for rel, code in FILES.items():
        (root / rel).write_text(textwrap.dedent(code))
    sys.path.insert(0, str(tmp_path))
    try:
        yield "reg_modules_pkg"
    finally:
        sys.path.remove(str(tmp_path))
        for key in [k for k in sys.modules if k.startswith("reg_modules_pkg")]:
            del sys.modules[key]


def test_module_names_sorted(package: str) -> None:
    assert registry.module_names(package) == ["alpha", "beta", "gamma"]


def test_collects_each_extension(package: str) -> None:
    jobs, crons = registry.collect_jobs(package)
    assert [j.__name__ for j in jobs] == ["sync_alpha"]
    assert crons == ["cron-alpha"]
    assert [name for name, _ in registry.collect_cli(package)] == ["alpha"]
    assert list(registry.collect_exporters(package)) == ["alpha"]
    assert list(registry.collect_deleters(package)) == ["beta"]
    assert list(registry.collect_moderation_handlers(package)) == ["beta_comment"]
    assert registry.collect_routers(package) == []


def test_real_modules_have_health_router() -> None:
    assert [name for name, _ in registry.collect_routers()] == ["health"]


def test_broken_import_inside_extension_is_not_hidden(package: str, tmp_path: Path) -> None:
    (tmp_path / package / "gamma" / "jobs.py").write_text("import module_that_does_not_exist\n")
    with pytest.raises(ModuleNotFoundError):
        registry.collect_jobs(package)
