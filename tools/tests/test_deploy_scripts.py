"""Checks infra/scripts/deploy.sh and rollback.sh (issue #122) with a simulated `ssh`."""

import os
import shutil
import stat
import subprocess  # noqa: S404
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
DEPLOY = ROOT / "infra/scripts/deploy.sh"
ROLLBACK = ROOT / "infra/scripts/rollback.sh"

# Fake ssh: logs the remote command (last argument). `cat .../current_tag` and `.../previous_tag`
# answer from FAKE_CURRENT / FAKE_PREVIOUS. A command containing FAKE_FAIL_PATTERN fails the first
# FAKE_FAIL_TIMES times it is seen (default 1).
FAKE_SSH = """#!/usr/bin/env bash
cmd="${@: -1}"
printf '%s\\n' "$cmd" >> "$FAKE_SSH_LOG"
case "$cmd" in
  "cat "*current_tag*) printf '%s' "${FAKE_CURRENT:-}"; exit 0 ;;
  "cat "*previous_tag*) printf '%s' "${FAKE_PREVIOUS:-}"; exit 0 ;;
esac
if [ -n "${FAKE_FAIL_PATTERN:-}" ] && [[ "$cmd" == *"$FAKE_FAIL_PATTERN"* ]]; then
  n=$(cat "$FAKE_SSH_LOG.fails" 2>/dev/null || echo 0)
  if [ "$n" -lt "${FAKE_FAIL_TIMES:-1}" ]; then
    echo $((n + 1)) > "$FAKE_SSH_LOG.fails"
    exit 255
  fi
fi
exit 0
"""


@pytest.fixture
def sim(tmp_path: Path) -> dict[str, str]:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    ssh = bin_dir / "ssh"
    ssh.write_text(FAKE_SSH)
    ssh.chmod(ssh.stat().st_mode | stat.S_IXUSR)
    env = {
        "PATH": f"{bin_dir}:{os.environ['PATH']}",
        "HOME": str(tmp_path),
        "FAKE_SSH_LOG": str(tmp_path / "ssh.log"),
        "STAGING_SSH_HOST": "staging.example.test",
        "STAGING_SSH_KEY": "not-a-real-key",
        "PRODUCTION_SSH_HOST": "prod.example.test",
        "PRODUCTION_SSH_KEY": "not-a-real-key",
        "DEPLOY_DIR": "/srv/prod",
    }
    return env


def run(
    script: Path, args: list[str], env: dict[str, str], **extra: str
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603
        ["bash", str(script), *args],  # noqa: S607
        env={**env, **extra},
        capture_output=True,
        text=True,
        check=False,
    )


def log(env: dict[str, str]) -> list[str]:
    path = Path(env["FAKE_SSH_LOG"])
    return path.read_text().splitlines() if path.exists() else []


@pytest.mark.parametrize("script", [DEPLOY, ROLLBACK])
def test_scripts_are_executable_and_valid_bash(script: Path) -> None:
    assert os.access(script, os.X_OK)
    assert subprocess.run(["bash", "-n", str(script)], check=False).returncode == 0  # noqa: S603, S607


@pytest.mark.skipif(shutil.which("shellcheck") is None, reason="shellcheck lipsește")
@pytest.mark.parametrize("script", [DEPLOY, ROLLBACK])
def test_shellcheck(script: Path) -> None:
    assert subprocess.run(["shellcheck", str(script)], check=False).returncode == 0  # noqa: S603, S607


def test_successful_deploy_runs_steps_in_order(sim: dict[str, str]) -> None:
    res = run(DEPLOY, ["staging", "abc123"], sim, FAKE_CURRENT="old1")
    assert res.returncode == 0, res.stderr
    cmds = log(sim)
    joined = "\n".join(cmds)
    assert "previous_tag" in joined and "old1" in joined
    order = [
        "pull",
        "up -d --wait --wait-timeout 300 db redis",
        "python -m montaro_api.cli db init",
        "up -d --remove-orphans --wait --wait-timeout 300",
        "/api/v1/health/ready",
    ]
    positions = [next(i for i, c in enumerate(cmds) if part in c) for part in order]
    assert positions == sorted(positions)
    assert any("current_tag" in c and "abc123" in c for c in cmds)
    assert "alembic" not in joined
    assert "MONTARO_IMAGE_TAG='abc123'" in joined
    assert "rollback" not in res.stderr.lower()


def test_smoke_failure_calls_rollback_with_previous_tag(sim: dict[str, str]) -> None:
    res = run(
        DEPLOY,
        ["production", "new9"],
        sim,
        FAKE_CURRENT="old1",
        FAKE_PREVIOUS="old1",
        FAKE_FAIL_PATTERN="/api/v1/health/ready",
        FAKE_FAIL_TIMES="1",
    )
    assert res.returncode == 1
    assert "Revin la versiunea anterioară" in res.stderr
    cmds = log(sim)
    assert any("MONTARO_IMAGE_TAG='old1'" in c and " up -d" in c for c in cmds)
    assert any("current_tag" in c and "old1" in c and c.startswith("printf") for c in cmds)


def test_migration_failure_rolls_back(sim: dict[str, str]) -> None:
    res = run(
        DEPLOY,
        ["staging", "new9"],
        sim,
        FAKE_PREVIOUS="old1",
        FAKE_FAIL_PATTERN="db init",
    )
    assert res.returncode == 1
    assert any("MONTARO_IMAGE_TAG='old1'" in c and " up -d" in c for c in log(sim))


def test_smoke_tests_cover_ready_endpoint_and_home_page(sim: dict[str, str]) -> None:
    run(DEPLOY, ["staging", "abc123"], sim)
    joined = "\n".join(log(sim))
    assert "API_DOMAIN" in joined and "/api/v1/health/ready" in joined
    assert "WEB_DOMAIN" in joined


def test_pull_failure_does_not_touch_running_services(sim: dict[str, str]) -> None:
    res = run(DEPLOY, ["staging", "abc123"], sim, FAKE_FAIL_PATTERN=" pull")
    assert res.returncode != 0
    assert not any(" up -d" in c for c in log(sim))


def test_rollback_failure_is_reported(sim: dict[str, str]) -> None:
    res = run(
        DEPLOY,
        ["staging", "new9"],
        sim,
        FAKE_PREVIOUS="old1",
        FAKE_FAIL_PATTERN="/api/v1/health/ready",
        FAKE_FAIL_TIMES="99",
    )
    assert res.returncode == 2
    assert "ROLLBACK EȘUAT" in res.stderr


@pytest.mark.parametrize("script,args", [(DEPLOY, ["staging", "abc"]), (ROLLBACK, ["staging"])])
def test_missing_secrets_stop_with_message(
    sim: dict[str, str], script: Path, args: list[str]
) -> None:
    del sim["STAGING_SSH_KEY"]
    res = run(script, args, sim)
    assert res.returncode == 1
    assert "STAGING_SSH_KEY" in res.stderr
    assert log(sim) == []


def test_missing_production_host_named(sim: dict[str, str]) -> None:
    del sim["PRODUCTION_SSH_HOST"]
    res = run(DEPLOY, ["production", "abc"], sim)
    assert res.returncode == 1
    assert "PRODUCTION_SSH_HOST" in res.stderr


def test_invalid_arguments(sim: dict[str, str]) -> None:
    assert run(DEPLOY, ["staging"], sim).returncode == 64
    assert run(DEPLOY, ["dev", "abc"], sim).returncode == 64
    assert run(DEPLOY, ["staging", "x; rm -rf /"], sim).returncode == 64
    assert run(ROLLBACK, [], sim).returncode == 64
    assert log(sim) == []


def test_rollback_uses_previous_tag(sim: dict[str, str]) -> None:
    res = run(ROLLBACK, ["staging"], sim, FAKE_PREVIOUS="old1")
    assert res.returncode == 0, res.stderr
    cmds = log(sim)
    assert any("MONTARO_IMAGE_TAG='old1'" in c and " pull" in c for c in cmds)
    assert any("MONTARO_IMAGE_TAG='old1'" in c and " up -d" in c for c in cmds)
    assert not any("db init" in c for c in cmds)  # no migrations on rollback


def test_rollback_without_previous_tag_fails(sim: dict[str, str]) -> None:
    res = run(ROLLBACK, ["staging"], sim)
    assert res.returncode == 1
    assert "tag anterior" in res.stderr
    assert not any(" up -d" in c for c in log(sim))


def test_expand_contract_rule_is_documented() -> None:
    text = DEPLOY.read_text()
    assert "expand/contract" in text
    assert "anterioară a aplicației" in text
