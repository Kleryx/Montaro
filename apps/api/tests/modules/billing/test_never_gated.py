"""Safety is never behind a subscription: no safety or navigation module may use billing.

A static scan of the source of those modules. It looks at imports, names and HTTP paths, and
skips docstrings and comments, so it only trips on real use.
"""

import ast
from pathlib import Path

import pytest

MODULES_DIR = Path(__file__).resolve().parents[3] / "montaro_api" / "modules"
GUARDED = [
    "alerts", "live_share", "trip_plans", "weather", "weather_warnings", "avalanche", "hazards",
    "trail_exits", "trails", "trail_profile", "trail_gpx", "pois", "saved_trails", "plans",
    "routing", "gpx", "mapconfig",
]  # fmt: skip
FORBIDDEN = {"billing", "entitlements"}


def _docstring_nodes(tree: ast.AST) -> set[int]:
    nodes: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Module | ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef):
            body = node.body
            if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant):
                nodes.add(id(body[0].value))
    return nodes


def violations(source: str) -> list[str]:
    """What in `source` imports, names or calls billing/entitlements."""
    tree = ast.parse(source)
    skip = _docstring_nodes(tree)
    found: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if FORBIDDEN & set(alias.name.split(".")):
                    found.append(f"import {alias.name}")
        elif isinstance(node, ast.ImportFrom):
            parts = set((node.module or "").split("."))
            parts |= {alias.name for alias in node.names}
            if FORBIDDEN & parts:
                found.append(f"from {node.module} import ...")
        elif isinstance(node, ast.Name) and node.id in FORBIDDEN:
            found.append(f"name {node.id}")
        elif isinstance(node, ast.Attribute) and node.attr in FORBIDDEN:
            found.append(f"attribute {node.attr}")
        elif (
            isinstance(node, ast.Constant)
            and isinstance(node.value, str)
            and id(node) not in skip
            and ("/billing" in node.value or "me/entitlements" in node.value)
        ):
            found.append(f"path {node.value}")
    return found


def test_guarded_modules_do_not_use_billing() -> None:
    offenders: dict[str, list[str]] = {}
    for module in GUARDED:
        folder = MODULES_DIR / module
        if not folder.is_dir():
            continue  # not built yet; the scan applies as soon as it exists
        for path in sorted(folder.rglob("*.py")):
            found = violations(path.read_text(encoding="utf-8"))
            if found:
                offenders[str(path.relative_to(MODULES_DIR))] = found
    assert not offenders, f"billing/entitlements used where safety must stay free: {offenders}"


@pytest.mark.parametrize(
    "source",
    [
        "from montaro_api.modules.billing.service import entitlements\n",
        "from montaro_api.modules import billing\n",
        "import montaro_api.modules.billing as b\n",
        "from montaro_api.modules.billing import service as s\n",
        "def f(db):\n    return entitlements(db)\n",
        "def f(x):\n    return x.billing.supporter\n",
        "def f(c):\n    return c.get('/api/v1/me/entitlements')\n",
        "def f(c):\n    return c.post('/api/v1/billing/portal')\n",
    ],
)
def test_the_scan_catches_a_bad_example(source: str) -> None:
    assert violations(source)


def test_the_scan_catches_a_bad_file_on_disk(tmp_path: Path) -> None:
    bad = tmp_path / "service.py"
    bad.write_text(
        "from montaro_api.modules.billing.service import entitlements\n", encoding="utf-8"
    )
    assert violations(bad.read_text(encoding="utf-8"))


def test_the_scan_ignores_docstrings_and_comments() -> None:
    source = '"""Free for all, never behind /billing."""\n\n# billing is unrelated\nX = 1\n'
    assert violations(source) == []
