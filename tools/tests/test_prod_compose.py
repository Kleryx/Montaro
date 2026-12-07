"""Verifică configurația de producție (issue-ul #99): compose, Caddyfile și /metrics."""

import json
import os
import shutil
import subprocess  # noqa: S404
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[2]
PROD = ROOT / "infra" / "prod"
COMPOSE = PROD / "docker-compose.prod.yml"
CADDYFILE = ROOT / "infra" / "caddy" / "Caddyfile"
CADDY = shutil.which("caddy") or str(Path.home() / "go" / "bin" / "caddy")

needs_docker = pytest.mark.skipif(shutil.which("docker") is None, reason="docker lipsește")
needs_caddy = pytest.mark.skipif(not Path(CADDY).exists(), reason="caddy lipsește")


@pytest.fixture(scope="module")
def compose() -> dict[str, Any]:
    res = subprocess.run(  # noqa: S603
        [  # noqa: S607
            "docker",
            "compose",
            "-f",
            str(COMPOSE),
            "--env-file",
            str(PROD / "env.example"),
            "--profile",
            "pipelines",
            "config",
            "--format",
            "json",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    data: dict[str, Any] = json.loads(res.stdout)
    return data


@needs_docker
def test_services(compose: dict[str, Any]) -> None:
    expected = {
        "caddy", "api", "worker", "web", "martin", "graphhopper", "redis", "db",
        "pipelines", "scheduler",
    }  # fmt: skip
    assert set(compose["services"]) == expected


@needs_docker
def test_only_caddy_publishes_ports(compose: dict[str, Any]) -> None:
    for name, service in compose["services"].items():
        published = {int(p["published"]) for p in service.get("ports", [])}
        assert published == ({80, 443} if name == "caddy" else set()), name


@needs_docker
def test_images_are_pinned(compose: dict[str, Any]) -> None:
    for name, service in compose["services"].items():
        tag = service["image"].rpartition(":")[2]
        assert tag and tag != "latest", name


@needs_docker
def test_pipelines_only_in_profile() -> None:
    res = subprocess.run(  # noqa: S603
        [  # noqa: S607
            "docker",
            "compose",
            "-f",
            str(COMPOSE),
            "--env-file",
            str(PROD / "env.example"),
            "config",
            "--services",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    assert not {"pipelines", "scheduler"} & set(res.stdout.split())


def test_env_example_covers_compose_variables() -> None:
    import re

    used = set(re.findall(r"\$\{([A-Z0-9_]+)", COMPOSE.read_text()))
    declared = {
        line.split("=", 1)[0]
        for line in (PROD / "env.example").read_text().splitlines()
        if "=" in line and not line.startswith("#")
    }
    assert used <= declared, used - declared


def test_env_example_has_no_secrets() -> None:
    values = {
        line.split("=", 1)[0]: line.split("=", 1)[1]
        for line in (PROD / "env.example").read_text().splitlines()
        if "=" in line and not line.startswith("#")
    }
    for key in values:
        if any(w in key for w in ("PASSWORD", "SECRET", "ACCESS_KEY")):
            assert values[key] == "", key


def test_caddyfile_blocks_metrics_and_sets_limits() -> None:
    text = CADDYFILE.read_text()
    assert "/metrics" in text
    assert "respond" in text and "404" in text
    assert 'Strict-Transport-Security "max-age=31536000; includeSubDomains"' in text
    assert "encode zstd gzip" in text
    assert "max_size 25MB" in text and "max_size 1MB" in text
    for var in ("{$WEB_DOMAIN}", "{$API_DOMAIN}", "{$TILES_DOMAIN}"):
        assert var in text


@needs_caddy
def test_caddy_validate() -> None:
    env = {
        **os.environ,
        "WEB_DOMAIN": "web.example.com",
        "API_DOMAIN": "api.example.com",
        "TILES_DOMAIN": "tiles.example.com",
        "ACME_EMAIL": "ops@example.com",
    }
    res = subprocess.run(  # noqa: S603
        [CADDY, "validate", "--config", str(CADDYFILE), "--adapter", "caddyfile"],
        capture_output=True,
        text=True,
        env=env,
    )
    assert res.returncode == 0, res.stderr
