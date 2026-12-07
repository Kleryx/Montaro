"""Verifică docker-compose.yml (issue-ul #21): servicii, porturi, profiluri și imagini."""

import json
import re
import shutil
import subprocess  # noqa: S404
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[2]

pytestmark = pytest.mark.skipif(shutil.which("docker") is None, reason="docker lipsește")


@pytest.fixture(scope="module")
def compose() -> dict[str, Any]:
    res = subprocess.run(  # noqa: S603
        ["docker", "compose", "--profile", "app", "--profile", "geo", "config", "--format", "json"],  # noqa: S607
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    data: dict[str, Any] = json.loads(res.stdout)
    return data


def ports(service: dict[str, Any]) -> set[str]:
    return {f"{p['published']}:{p['target']}" for p in service.get("ports", [])}


def test_services(compose: dict[str, Any]) -> None:
    expected = {
        "db",
        "redis",
        "s3",
        "s3-init",
        "mailpit",
        "api",
        "worker",
        "web",
        "martin",
        "graphhopper",
    }
    assert set(compose["services"]) == expected


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("db", {"27017:27017"}),
        ("redis", {"6379:6379"}),
        ("s3", {"9000:9000", "9001:9001"}),
        ("mailpit", {"1025:1025", "8025:8025"}),
        ("api", {"8000:8000"}),
        ("web", {"3000:3000"}),
        ("martin", {"3001:3000"}),
        ("graphhopper", {"8989:8989"}),
    ],
)
def test_ports(compose: dict[str, Any], name: str, expected: set[str]) -> None:
    assert ports(compose["services"][name]) == expected


def test_profiles(compose: dict[str, Any]) -> None:
    services = compose["services"]
    for name in ("db", "redis", "s3", "s3-init", "mailpit"):
        assert not services[name].get("profiles")
    for name in ("api", "worker", "web"):
        assert services[name]["profiles"] == ["app"]
    for name in ("martin", "graphhopper"):
        assert services[name]["profiles"] == ["geo"]


@pytest.mark.parametrize("name", ["db", "redis", "s3", "mailpit"])
def test_healthchecks(compose: dict[str, Any], name: str) -> None:
    assert compose["services"][name]["healthcheck"]["test"]


def test_fixed_image_tags(compose: dict[str, Any]) -> None:
    for name, service in compose["services"].items():
        image = service.get("image")
        if image is None:
            continue
        assert re.search(r":[^/]+$", image), f"{name}: imagine fără tag"
        assert not image.endswith(":latest"), f"{name}: tag latest"
    for path in [*ROOT.glob("infra/docker/*Dockerfile"), ROOT / "infra/graphhopper/Dockerfile"]:
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.startswith("FROM "):
                image = line.split()[1]
                if image == "scratch":  # etapă finală aplatizată (web.Dockerfile)
                    continue
                assert ":" in image and not image.endswith(":latest"), f"{path}: {image}"


def test_database_is_mongodb(compose: dict[str, Any]) -> None:
    # ADR 0002: MongoDB; test databases are created by the test fixtures, no init script.
    assert compose["services"]["db"]["image"].startswith("mongo:")
    assert compose["services"]["api"]["environment"]["MONGODB_URL"].startswith("mongodb://db:")


def test_buckets(compose: dict[str, Any]) -> None:
    script = " ".join(compose["services"]["s3-init"]["command"])
    for bucket in ("montaro-data", "montaro-media", "montaro-tiles", "montaro-exports"):
        assert bucket in script


def test_makefile_targets() -> None:
    makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
    for target in ("dev", "dev-app", "dev-geo", "down", "down-clean", "logs"):
        assert re.search(rf"^{target}:", makefile, re.M), target
    assert "--profile app up -d" in makefile and "--profile geo up -d" in makefile
    assert "down -v" in makefile
