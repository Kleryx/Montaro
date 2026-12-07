"""Verifică configurația de backup (issue #123): PBM, programul, retenția, workflow-ul și docs."""

import os
import re
import shutil
import subprocess  # noqa: S404
from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
BACKUP = ROOT / "infra" / "backup"
WORKFLOW = ROOT / ".github" / "workflows" / "backup-restore-test.yml"
DOC = ROOT / "docs" / "operare" / "backup.md"

ENV = {
    "BACKUP_S3_REGION": "auto",
    "BACKUP_S3_BUCKET": "montaro-backups",
    "BACKUP_S3_ENDPOINT": "https://s3.example.com",
    "BACKUP_S3_ACCESS_KEY": "access",
    "BACKUP_S3_SECRET_KEY": "secret",
    "BACKUP_ENCRYPTION_KEY": "0123456789abcdef0123456789abcdef",
}


def render(**overrides: str) -> subprocess.CompletedProcess[str]:
    env = {"PATH": os.environ["PATH"], **ENV, **overrides}
    return subprocess.run(  # noqa: S603
        ["sh", str(BACKUP / "render-config.sh")],  # noqa: S607
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )


def rendered() -> dict[str, Any]:
    res = render()
    assert res.returncode == 0, res.stderr
    data: dict[str, Any] = yaml.safe_load(res.stdout)
    return data


def schedule_rows(name: str) -> list[list[str]]:
    rows = []
    for line in (BACKUP / name).read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            rows.append(line.split(None, 3))
    return rows


def test_pbm_storage_is_s3_bucket_montaro_backups() -> None:
    cfg = rendered()
    assert cfg["storage"]["type"] == "s3"
    assert cfg["storage"]["s3"]["bucket"] == "montaro-backups"
    template = (BACKUP / "pbm-config.tmpl.yaml").read_text()
    assert "${BACKUP_S3_BUCKET}" in template
    example = (BACKUP / "backup.env.example").read_text()
    assert "BACKUP_S3_BUCKET=montaro-backups" in example


def test_pbm_encryption_is_aes256_with_key_from_secret() -> None:
    sse = rendered()["storage"]["s3"]["serverSideEncryption"]
    assert sse["sseCustomerAlgorithm"] == "AES256"
    assert sse["sseCustomerKey"] == ENV["BACKUP_ENCRYPTION_KEY"]
    template = (BACKUP / "pbm-config.tmpl.yaml").read_text()
    assert "${BACKUP_ENCRYPTION_KEY}" in template
    assert ENV["BACKUP_ENCRYPTION_KEY"] not in template


def test_unencrypted_config_is_refused() -> None:
    res = render(BACKUP_ENCRYPTION_KEY="")
    assert res.returncode != 0
    assert "necriptate" in res.stderr
    assert render(BACKUP_ENCRYPTION_KEY="prea-scurta").returncode != 0


def test_unencrypted_only_with_explicit_test_flag() -> None:
    res = render(BACKUP_ENCRYPTION_KEY="", BACKUP_ALLOW_UNENCRYPTED="1")
    assert res.returncode == 0
    assert "serverSideEncryption" not in res.stdout
    for path in BACKUP.glob("*.yml"):
        assert "BACKUP_ALLOW_UNENCRYPTED" not in path.read_text()
    assert "BACKUP_ALLOW_UNENCRYPTED" not in (BACKUP / "backup.env.example").read_text()


def test_continuous_archiving_every_5_minutes() -> None:
    cfg = rendered()
    assert cfg["pitr"]["enabled"] is True
    assert cfg["pitr"]["oplogSpanMin"] == 5


def test_schedule_full_sunday_and_daily_at_0200() -> None:
    rows = schedule_rows("schedule.pbm")
    full = [r for r in rows if r[3].endswith("backup.sh full")]
    daily = [r for r in rows if r[3].endswith("backup.sh daily")]
    assert full == [["0", "2", "0", "sh /backup/backup.sh full"]]
    assert len(daily) == 1
    assert daily[0][:2] == ["0", "2"]
    assert daily[0][2].split(",") == ["1", "2", "3", "4", "5", "6"]


def test_retention_keeps_four_full_backups() -> None:
    script = (BACKUP / "backup.sh").read_text()
    assert "KEEP_FULL=${BACKUP_KEEP_FULL:-4}" in script
    assert "pbm delete-backup --older-than" in script


def test_retention_deletes_only_older_than_fourth_newest(tmp_path: Path) -> None:
    fake = tmp_path / "pbm"
    names = [f"2026-11-{day:02d}T02:00:05Z" for day in (1, 8, 15, 22, 29)] + [
        "2026-12-06T02:00:05Z"
    ]
    listing = "\n".join(f"  {n}      logical      no   no   {n[:-1]}  5s" for n in names)
    listing = "  NAME  TYPE  PROFILE  SELECTIVE  BASE  RESTORE TIME  DURATION\n" + listing
    fake.write_text(
        f'#!/bin/sh\nif [ "$1" = list ]; then cat <<L\nBackup snapshots:\n{listing}\nL\n'
        'else echo "pbm $*"; fi\n'
    )
    fake.chmod(0o755)
    env = {"PATH": f"{tmp_path}:{os.environ['PATH']}"}
    res = subprocess.run(  # noqa: S603
        ["sh", str(BACKUP / "backup.sh"), "retention"],  # noqa: S607
        capture_output=True,
        text=True,
        env=env,
        check=True,
    )
    assert "pbm delete-backup --older-than=2026-11-15T02:00:05Z --type=logical --yes" in res.stdout


def test_scripts_are_valid_shell() -> None:
    for name in ("render-config.sh", "backup.sh", "scheduler.sh", "entrypoint.sh", "media-sync.sh"):
        res = subprocess.run(  # noqa: S603
            ["sh", "-n", str(BACKUP / name)],  # noqa: S607
            capture_output=True,
            text=True,
            check=False,
        )
        assert res.returncode == 0, f"{name}: {res.stderr}"
    for name in ("restore-test.sh", "tests/test_restore.sh"):
        res = subprocess.run(  # noqa: S603
            ["bash", "-n", str(BACKUP / name)],  # noqa: S607
            capture_output=True,
            text=True,
            check=False,
        )
        assert res.returncode == 0, f"{name}: {res.stderr}"
        assert os.access(BACKUP / name, os.X_OK)


def test_restore_test_checks_data_and_cleans_up() -> None:
    script = (BACKUP / "restore-test.sh").read_text()
    assert "set -euo pipefail" in script
    assert "trap cleanup EXIT" in script
    assert "users <= 0 || trails <= 0 || !lastImport" in script
    assert "import_runs" in script


def test_media_sync_copies_without_deleting() -> None:
    script = (BACKUP / "media-sync.sh").read_text()
    assert "rclone copy" in script
    assert "rclone sync" not in script
    assert schedule_rows("schedule.media") == [["0", "3", "0", "sh /backup/media-sync.sh"]]
    compose = yaml.safe_load((BACKUP / "docker-compose.backup.yml").read_text())
    assert "MEDIA_SRC_BUCKET" in compose["services"]["media-sync"]["environment"]


@pytest.fixture(scope="module")
def workflow() -> dict[str, Any]:
    data: dict[str, Any] = yaml.safe_load(WORKFLOW.read_text())
    return data


def test_workflow_runs_monthly_at_0500_utc(workflow: dict[str, Any]) -> None:
    triggers = workflow[True] if True in workflow else workflow["on"]  # YAML 1.1: `on` -> True
    assert triggers["schedule"] == [{"cron": "0 5 1 * *"}]
    assert "workflow_dispatch" in triggers


def test_workflow_runs_restore_test_over_ssh(workflow: dict[str, Any]) -> None:
    steps = workflow["jobs"]["restore-test"]["steps"]
    runs = "\n".join(step.get("run", "") for step in steps)
    assert "ssh " in runs
    assert "infra/backup/restore-test.sh" in runs
    assert "continue-on-error" not in WORKFLOW.read_text()
    assert workflow["permissions"] == {"contents": "read"}


def test_workflow_has_no_secrets_inline() -> None:
    text = WORKFLOW.read_text()
    assert "BEGIN OPENSSH" not in text
    assert re.findall(r"secrets\.\w+", text)


def test_compose_backup_services_and_pinned_images() -> None:
    compose = yaml.safe_load((BACKUP / "docker-compose.backup.yml").read_text())
    assert {"db", "pbm-agent", "backup-scheduler", "media-sync", "rs-init"} <= set(
        compose["services"]
    )
    for name, service in compose["services"].items():
        image = service.get("image", "")
        assert not image.endswith(":latest"), name
    assert "--replSet" in compose["services"]["db"]["command"]


@pytest.mark.skipif(shutil.which("docker") is None, reason="docker lipsește")
def test_backup_compose_is_valid_with_prod_compose() -> None:
    prod = ROOT / "infra" / "prod"
    res = subprocess.run(  # noqa: S603
        [  # noqa: S607
            "docker",
            "compose",
            "-f",
            str(prod / "docker-compose.prod.yml"),
            "-f",
            str(BACKUP / "docker-compose.backup.yml"),
            "--env-file",
            str(prod / "env.example"),
            "--env-file",
            str(BACKUP / "backup.env.example"),
            "config",
            "-q",
        ],  # fmt: skip
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stderr


def docker_daemon_up() -> bool:
    if shutil.which("docker") is None:
        return False
    res = subprocess.run(  # noqa: S603
        ["docker", "info"],  # noqa: S607
        capture_output=True,
        check=False,
    )
    return res.returncode == 0


@pytest.mark.skipif(not docker_daemon_up(), reason="demonul Docker nu rulează")
def test_restore_script_restores_a_backup_created_in_the_test() -> None:
    res = subprocess.run(  # noqa: S603
        ["bash", str(BACKUP / "tests" / "test_restore.sh")],  # noqa: S607
        capture_output=True,
        text=True,
        timeout=1500,
        check=False,
    )
    assert res.returncode == 0, res.stdout + res.stderr


def test_doc_has_rpo_rto_and_point_in_time_steps() -> None:
    text = DOC.read_text()
    assert "RPO" in text and "5 minute" in text
    assert "RTO" in text and "4 ore" in text
    assert "pbm restore --time" in text
    assert "restaurare la un moment dat" in text.lower()
    assert "restaurare completă" in text.lower()
    assert "montaro-backups" in text
