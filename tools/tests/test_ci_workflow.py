"""Checks .github/workflows/ci.yml (issue #27): jobs, filters, ci-ok, timeouts, concurrency,
and that `make ci` runs the same commands as the `js` and `python` jobs."""

import json
import re
import subprocess  # noqa: S404
import sys
from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW: dict[Any, Any] = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text())
JOBS: dict[str, Any] = WORKFLOW["jobs"]
sys.path.insert(0, str(ROOT / "tools"))

from ci.check_no_db_skips import db_skips  # noqa: E402
from ci.ci_ok import failures  # noqa: E402


def runs(job: str) -> list[str]:
    return [" ".join(step["run"].split()) for step in JOBS[job]["steps"] if "run" in step]


def test_triggers_and_concurrency() -> None:
    triggers = WORKFLOW.get("on", WORKFLOW.get(True))
    assert "pull_request" in triggers
    assert triggers["push"]["branches"] == ["main"]
    assert WORKFLOW["concurrency"]["cancel-in-progress"] is True
    assert "github.ref" in WORKFLOW["concurrency"]["group"]


def test_jobs_and_timeouts() -> None:
    assert set(JOBS) == {"changes", "js", "python", "e2e", "compose", "ci-ok"}
    for name, job in JOBS.items():
        assert job["timeout-minutes"] == 20, name


def test_change_filters() -> None:
    step = next(
        s for s in JOBS["changes"]["steps"] if s.get("uses", "").startswith("dorny/paths-filter")
    )
    filters = yaml.safe_load(step["with"]["filters"])
    for name in ("web", "mobile", "api", "pipelines", "infra", "i18n"):
        assert name in filters
        assert JOBS["changes"]["outputs"][name] == f"${{{{ steps.filter.outputs.{name} }}}}"
    assert {"apps/web/**", "packages/!(geo-py)/**"} <= set(filters["web"])
    assert filters["mobile"] == ["apps/mobile/**"]
    assert {"apps/api/**", "packages/geo-py/**"} <= set(filters["api"])
    assert set(filters["pipelines"]) == {"pipelines/**", "packages/geo-py/**"}
    assert set(filters["infra"]) == {"infra/**", "docker-compose.yml"}
    assert filters["i18n"] == ["packages/i18n/**"]


def test_job_conditions() -> None:
    assert "outputs.web" in JOBS["js"]["if"]
    assert "outputs.web" not in JOBS["python"]["if"]
    assert "outputs.api" in JOBS["python"]["if"] and "outputs.pipelines" in JOBS["python"]["if"]
    # e2e runs alongside js; ci-ok gates on both.
    assert JOBS["e2e"]["needs"] == "changes"
    assert "needs.js" not in JOBS["e2e"]["if"]
    assert "outputs.web" in JOBS["e2e"]["if"]
    assert "outputs.tooling" not in JOBS["e2e"]["if"]
    assert "outputs.infra" in JOBS["compose"]["if"]
    assert "outputs.web" not in JOBS["compose"]["if"]


def test_js_steps() -> None:
    assert runs("js") == [
        "pnpm install --frozen-lockfile",
        "pnpm lint",
        "pnpm typecheck",
        "pnpm test",
        "pnpm --filter @montaro/i18n check",
    ]
    setup = next(
        s for s in JOBS["js"]["steps"] if s.get("uses", "").startswith("actions/setup-node")
    )
    assert setup["with"] == {"node-version": 24, "cache": "pnpm"}


def test_python_steps_and_services() -> None:
    job = JOBS["python"]
    assert job["services"]["db"]["image"] == "mongo:8.0"
    assert job["services"]["redis"]["image"] == "redis:7-alpine"
    commands = runs("python")
    assert "uv sync --frozen" in commands
    assert job["env"]["MONGODB_URL_TEST"].startswith("mongodb://localhost:27017/")
    pytest_cmd = next(c for c in commands if c.startswith("uv run pytest"))
    assert "--cov-fail-under=75" in pytest_cmd
    for package in ("montaro_api", "montaro_pipelines", "montaro_geo"):
        assert f"--cov={package}" in pytest_cmd


def test_e2e_uploads_report_on_failure() -> None:
    upload = next(
        s for s in JOBS["e2e"]["steps"] if s.get("uses", "").startswith("actions/upload-artifact")
    )
    assert upload["if"] == "failure()"
    assert "pnpm --filter @montaro/web test:e2e" in runs("e2e")


def test_ci_ok_depends_on_everything() -> None:
    assert set(JOBS["ci-ok"]["needs"]) == set(JOBS) - {"ci-ok"}
    assert JOBS["ci-ok"]["if"] == "always()"


@pytest.mark.parametrize(
    ("results", "ok"),
    [
        (
            {
                "changes": "success",
                "js": "success",
                "e2e": "success",
                "python": "skipped",
                "compose": "skipped",
            },
            True,
        ),
        (
            {
                "changes": "success",
                "js": "success",
                "e2e": "success",
                "python": "failure",
                "compose": "skipped",
            },
            False,
        ),
        (
            {
                "changes": "success",
                "js": "cancelled",
                "e2e": "skipped",
                "python": "skipped",
                "compose": "skipped",
            },
            False,
        ),
        (
            {
                "changes": "skipped",
                "js": "skipped",
                "e2e": "skipped",
                "python": "skipped",
                "compose": "skipped",
            },
            False,
        ),
    ],
)
def test_ci_ok_gate(results: dict[str, str], ok: bool) -> None:
    needs = {job: {"result": result, "outputs": {}} for job, result in results.items()}
    assert (failures(needs) == []) is ok


def test_ci_ok_script_exit_code() -> None:
    needs = {"changes": {"result": "success"}, "python": {"result": "failure"}}
    proc = subprocess.run(  # noqa: S603
        [sys.executable, str(ROOT / "tools/ci/ci_ok.py")],
        env={"NEEDS": json.dumps(needs)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 1
    assert "python: failure" in proc.stdout


def test_db_skips_detected(tmp_path: Path) -> None:
    report = tmp_path / "report.xml"
    report.write_text(
        '<testsuites><testsuite><testcase classname="a" name="ok"/>'
        '<testcase classname="b" name="needs_db">'
        '<skipped message="baza de test indisponibilă: rulează `make dev`"/></testcase>'
        '<testcase classname="c" name="other_skip"><skipped message="docker lipsește"/></testcase>'
        "</testsuite></testsuites>",
        encoding="utf-8",
    )
    assert db_skips(report) == ["b::needs_db"]


def test_make_ci_matches_js_and_python_jobs() -> None:
    makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
    recipe = re.search(r"^ci:\n((?:\t.*\n)+)", makefile, re.M)
    assert recipe, "lipsește ținta ci"
    local = [" ".join(line.split()) for line in recipe.group(1).splitlines()]
    for command in runs("js") + runs("python"):
        if command.startswith("psql"):
            continue  # CI creates the test database; locally `make dev` does
        assert command in local, command


def test_e2e_uses_the_matching_playwright_image() -> None:
    image = JOBS["e2e"]["container"]["image"]
    version = str(JOBS["e2e"]["env"]["PLAYWRIGHT_IMAGE_VERSION"])
    assert image.startswith(f"mcr.microsoft.com/playwright:v{version}-")
    lock = (ROOT / "pnpm-lock.yaml").read_text(encoding="utf-8")
    assert f"'@playwright/test@{version}':" in lock
    assert not any("playwright install" in cmd for cmd in runs("e2e"))
