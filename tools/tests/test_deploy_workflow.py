"""Checks .github/workflows/deploy.yml (issue #122): jobs, conditions, concurrency, secrets."""

from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parents[2]
TEXT = (ROOT / ".github/workflows/deploy.yml").read_text()
WORKFLOW: dict[Any, Any] = yaml.safe_load(TEXT)
JOBS: dict[str, Any] = WORKFLOW["jobs"]


def step_runs(job: str) -> str:
    return "\n".join(s["run"] for s in JOBS[job]["steps"] if "run" in s)


def test_triggers() -> None:
    triggers: dict[str, Any] = WORKFLOW.get("on") or WORKFLOW[True]
    assert set(triggers) == {"push"}
    assert triggers["push"]["branches"] == ["main"]
    assert triggers["push"]["tags"] == ["v*"]


def test_jobs() -> None:
    assert set(JOBS) == {"images", "staging", "production"}
    for name, job in JOBS.items():
        assert job["timeout-minutes"] > 0, name


def test_images_published_to_ghcr_with_sha_tag() -> None:
    job = JOBS["images"]
    assert job["permissions"]["packages"] == "write"
    assert {m["image"] for m in job["strategy"]["matrix"]["include"]} == {
        "api",
        "web",
        "graphhopper",
    }
    build = next(
        s for s in job["steps"] if str(s.get("uses", "")).startswith("docker/build-push-action")
    )
    assert build["with"]["push"] is True
    assert build["with"]["tags"].endswith(":${{ github.sha }}")
    assert "ghcr.io" in TEXT


def test_staging_on_main_only() -> None:
    job = JOBS["staging"]
    assert job["if"] == "github.ref == 'refs/heads/main'"
    assert job["needs"] == "images"
    assert 'deploy.sh staging "${{ github.sha }}"' in step_runs("staging")


def test_production_on_tags_with_manual_approval_environment() -> None:
    job = JOBS["production"]
    assert job["if"] == "startsWith(github.ref, 'refs/tags/v')"
    assert job["needs"] == "images"
    assert job["environment"] == "production"
    assert 'deploy.sh production "${{ github.sha }}"' in step_runs("production")


def test_one_deploy_at_a_time_per_environment() -> None:
    groups = {}
    for name in ("staging", "production"):
        conc = JOBS[name]["concurrency"]
        assert conc["cancel-in-progress"] is False
        groups[name] = conc["group"]
    assert groups["staging"] != groups["production"]
    assert groups["staging"] == "deploy-staging"
    assert groups["production"] == "deploy-production"


def test_missing_secrets_stop_the_job_with_a_message() -> None:
    for name, secrets in (
        ("staging", ["STAGING_SSH_HOST", "STAGING_SSH_KEY"]),
        ("production", ["PRODUCTION_SSH_HOST", "PRODUCTION_SSH_KEY"]),
    ):
        steps = JOBS[name]["steps"]
        first = steps[0]
        assert "uses" not in first  # runs before checkout, so it fails fast
        for secret in secrets:
            assert first["env"][secret] == "${{ secrets." + secret + " }}"
            assert f'[ -n "${secret}" ]' in first["run"]
        assert "::error::" in first["run"]
        assert "exit 1" in first["run"]
        deploy_step = steps[-1]
        for secret in secrets:
            assert secret in deploy_step["env"]


def test_no_secret_values_in_workflow() -> None:
    assert "BEGIN OPENSSH" not in TEXT
