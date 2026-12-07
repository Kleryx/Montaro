"""Checks the mobile build setup (issue #92): `.github/workflows/mobile.yml`, the EAS profiles in
`apps/mobile/eas.json` and the sections of `docs/mobil/publicare.md`."""

import json
import os
import shutil
import subprocess  # noqa: S404
from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW: dict[Any, Any] = yaml.safe_load(
    (ROOT / ".github/workflows/mobile.yml").read_text(encoding="utf-8")
)
JOBS: dict[str, Any] = WORKFLOW["jobs"]
EAS: dict[str, Any] = json.loads((ROOT / "apps/mobile/eas.json").read_text(encoding="utf-8"))
DOC = (ROOT / "docs/mobil/publicare.md").read_text(encoding="utf-8")
MISSING_TOKEN = "Secretul EXPO_TOKEN lipsește (vezi issue-ul uman pentru contul Expo)"  # noqa: S105


def runs(job: str) -> list[str]:
    return [" ".join(step["run"].split()) for step in JOBS[job]["steps"] if "run" in step]


def token_check() -> dict[str, Any]:
    return next(s for s in JOBS["build"]["steps"] if "EXPO_TOKEN" in s.get("run", ""))


def test_triggers() -> None:
    # PyYAML reads the bare `on` key as True.
    triggers: dict[str, Any] = WORKFLOW["on"] if "on" in WORKFLOW else WORKFLOW[True]
    assert triggers["pull_request"]["paths"] == ["apps/mobile/**"]
    assert triggers["push"]["tags"] == ["mobile-v*"]
    assert "branches" not in triggers["push"]


def test_pull_request_checks() -> None:
    job = JOBS["checks"]
    assert job["if"] == "github.event_name == 'pull_request'"
    assert job["defaults"]["run"]["working-directory"] == "apps/mobile"
    assert runs("checks") == [
        "pnpm install --frozen-lockfile",
        "npx expo-doctor",
        "npx tsc --noEmit",
        "npx jest",
    ]


def test_tag_build() -> None:
    job = JOBS["build"]
    assert "github.event_name == 'push'" in job["if"]
    assert "refs/tags/mobile-v" in job["if"]
    assert job["env"]["EXPO_TOKEN"] == "${{ secrets.EXPO_TOKEN }}"  # noqa: S105
    assert runs("build")[-1] == "eas build --platform all --profile production --non-interactive"


def test_token_is_checked_before_anything_else() -> None:
    assert JOBS["build"]["steps"][0] is token_check()
    assert MISSING_TOKEN in token_check()["run"]


def test_no_secret_values_in_workflow() -> None:
    text = (ROOT / ".github/workflows/mobile.yml").read_text(encoding="utf-8")
    for line in text.splitlines():
        if "EXPO_TOKEN:" in line or "token:" in line:
            assert "${{ secrets.EXPO_TOKEN }}" in line, line


@pytest.mark.skipif(shutil.which("bash") is None, reason="bash is needed to run the step")
@pytest.mark.parametrize(
    ("token", "fails"),
    [(None, True), ("", True), ("test-token", False)],
    ids=["unset", "empty", "set"],
)
def test_token_check_step(token: str | None, fails: bool) -> None:
    env = {k: v for k, v in os.environ.items() if k != "EXPO_TOKEN"}
    if token is not None:
        env["EXPO_TOKEN"] = token
    result = subprocess.run(  # noqa: S603
        ["bash", "-e", "-c", token_check()["run"]],  # noqa: S607
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if fails:
        assert result.returncode != 0
        assert MISSING_TOKEN in result.stdout
        assert MISSING_TOKEN in result.stderr
    else:
        assert result.returncode == 0
        assert MISSING_TOKEN not in result.stdout + result.stderr


def test_eas_profiles() -> None:
    builds = EAS["build"]
    assert set(builds) == {"development", "preview", "production"}
    assert builds["development"]["developmentClient"] is True
    assert builds["development"]["distribution"] == "internal"
    assert builds["preview"]["distribution"] == "internal"
    assert builds["production"]["distribution"] == "store"
    for name, profile in builds.items():
        assert profile["channel"] == name


def test_eas_has_no_credentials() -> None:
    text = json.dumps(EAS).lower()
    for word in ("password", "apikey", "keystore", "p12", "serviceaccountkeypath", "token"):
        assert word not in text


@pytest.mark.parametrize(
    "heading",
    [
        "## Ce trebuie configurat de un om",
        "## Profilurile de build",
        "## Pașii de publicare",
        "## Etichetele de confidențialitate",
        "## Capturile de ecran",
        "## Textele magazinelor",
        "### Română",
        "### English",
    ],
)
def test_publishing_doc_sections(heading: str) -> None:
    assert heading in DOC.splitlines()


def test_privacy_labels() -> None:
    section = DOC.split("## Etichetele de confidențialitate")[1].split("\n## ")[0]
    for data in ("Locația", "e-mail", "Conținut creat de utilizator"):
        assert data in section
    assert "Nu există urmărire publicitară" in section
