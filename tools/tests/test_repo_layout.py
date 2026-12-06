"""Verifică structura monorepo-ului stabilită în issue-ul #19."""

import json
import shutil
import subprocess  # noqa: S404
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]

TS_PACKAGES = ["tokens", "ui", "i18n", "geo", "map-style", "safety-data"]

FILES = [
    ".editorconfig",
    ".env.example",
    ".gitignore",
    ".nvmrc",
    ".python-version",
    "Makefile",
    "README.md",
    "package.json",
    "pnpm-workspace.yaml",
    "pyproject.toml",
    "CLAUDE.md",
    ".github/ISSUE_TEMPLATE/.gitkeep",
    ".github/workflows/.gitkeep",
    "apps/api/pyproject.toml",
    "apps/api/migrations/.gitkeep",
    "apps/api/montaro_api/__init__.py",
    "apps/api/montaro_api/core/__init__.py",
    "apps/api/montaro_api/modules/__init__.py",
    "apps/api/tests/__init__.py",
    "apps/api/tests/test_import.py",
    "apps/web/README.md",
    "apps/mobile/README.md",
    "packages/config/tsconfig.base.json",
    "packages/config/eslint.config.js",
    "packages/config/prettier.config.js",
    "packages/config/package.json",
    "packages/i18n/locales/ro/.gitkeep",
    "packages/i18n/locales/en/.gitkeep",
    "packages/geo-py/pyproject.toml",
    "packages/geo-py/montaro_geo/__init__.py",
    "packages/geo-py/tests/test_import.py",
    "pipelines/pyproject.toml",
    "pipelines/montaro_pipelines/__init__.py",
    "pipelines/tests/test_import.py",
    "infra/docker/.gitkeep",
    "infra/postgres/.gitkeep",
    "infra/martin/.gitkeep",
    "infra/graphhopper/.gitkeep",
    "infra/caddy/.gitkeep",
    "infra/scripts/.gitkeep",
    "tools/README.md",
    "tools/tests/test_repo_layout.py",
    "content/README.md",
    "data/README.md",
    "data/.gitkeep",
    "docs/adr/0001-monorepo.md",
    "docs/produs/.gitkeep",
    "docs/api/.gitkeep",
] + [
    f"packages/{name}/{file}"
    for name in TS_PACKAGES
    for file in ("package.json", "tsconfig.json", "src/index.ts", "src/index.test.ts")
]


@pytest.mark.parametrize("rel", FILES)
def test_file_exists(rel: str) -> None:
    assert (ROOT / rel).is_file(), f"lipsește {rel}"


def test_root_package_json() -> None:
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    assert pkg["name"] == "montaro"
    assert pkg["private"] is True
    assert pkg["packageManager"].startswith("pnpm@10.")
    assert pkg["engines"] == {"node": ">=24"}
    for script in ("lint", "typecheck", "test", "format"):
        assert pkg["scripts"][script] == f"pnpm -r --if-present {script}"


@pytest.mark.parametrize("name", TS_PACKAGES)
def test_ts_package(name: str) -> None:
    pkg = json.loads((ROOT / f"packages/{name}/package.json").read_text(encoding="utf-8"))
    assert pkg["name"] == f"@montaro/{name}"
    assert pkg["type"] == "module"
    assert {"lint", "typecheck", "test"} <= set(pkg["scripts"])


def test_versions() -> None:
    assert (ROOT / ".python-version").read_text().strip() == "3.13"
    assert (ROOT / ".nvmrc").read_text().strip() == "24"


@pytest.mark.skipif(shutil.which("git") is None or not (ROOT / ".git").exists(), reason="fără git")
def test_gitignore_data() -> None:
    def ignored(rel: str) -> bool:
        res = subprocess.run(  # noqa: S603
            ["git", "check-ignore", "-q", rel],  # noqa: S607
            cwd=ROOT,
            check=False,
        )
        return res.returncode == 0

    assert ignored("data/romania.osm.pbf")
    assert ignored(".env")
    assert not ignored("data/README.md")
    assert not ignored("data/.gitkeep")
