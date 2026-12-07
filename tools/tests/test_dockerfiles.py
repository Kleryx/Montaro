"""Verifică static imaginile Docker de producție și jobul `docker-build` (issue-ul #63)."""

import re
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
API = (ROOT / "infra/docker/api.Dockerfile").read_text(encoding="utf-8")
WEB = (ROOT / "infra/docker/web.Dockerfile").read_text(encoding="utf-8")
IGNORE = (ROOT / ".dockerignore").read_text(encoding="utf-8").splitlines()
WORKFLOW = yaml.safe_load((ROOT / ".github/workflows/docker-build.yml").read_text(encoding="utf-8"))
NEXT_CONFIG = (ROOT / "apps/web/next.config.ts").read_text(encoding="utf-8")


def instructions(dockerfile: str, name: str) -> list[str]:
    """Liniile instrucțiunii `name`, cu continuările `\\` unite."""
    joined = re.sub(r"\\\n\s*", " ", dockerfile)
    return [line.strip() for line in joined.splitlines() if line.strip().startswith(name + " ")]


def final_stage(dockerfile: str) -> str:
    return re.split(r"^FROM ", dockerfile, flags=re.M)[-1]


@pytest.mark.parametrize("dockerfile", [API, WEB], ids=["api", "web"])
class TestAmbeleImagini:
    def test_ruleaza_ca_utilizator_fara_privilegii(self, dockerfile: str) -> None:
        users = instructions(final_stage(dockerfile), "USER")
        assert users, "lipsește USER în etapa finală"
        assert users[-1].split()[1].split(":")[0] == "10001"

    def test_are_healthcheck(self, dockerfile: str) -> None:
        assert instructions(final_stage(dockerfile), "HEALTHCHECK")

    def test_fara_env_sau_date_copiate(self, dockerfile: str) -> None:
        for line in instructions(dockerfile, "COPY") + instructions(dockerfile, "ADD"):
            assert ".env" not in line
            assert "data/" not in line.split("--from")[0]

    def test_etapa_finala_nu_pleaca_de_la_imaginea_de_build(self, dockerfile: str) -> None:
        assert "AS build" not in instructions(final_stage(dockerfile), "FROM")


class TestApi:
    def test_doua_etape_uv_apoi_python_slim(self) -> None:
        froms = re.findall(r"^FROM (\S+)", API, flags=re.M)
        assert froms == ["python:3.13-slim", "python:3.13-slim"]
        assert "pip install --no-cache-dir uv==" in API

    def test_comanda_uvicorn_ceruta(self) -> None:
        cmd = instructions(API, "CMD")[-1]
        for part in [
            "montaro_api.main:app",
            '"--host", "0.0.0.0"',
            '"--port", "8000"',
            '"--workers", "2"',
            "--proxy-headers",
            "--forwarded-allow-ips=*",
        ]:
            assert part in cmd

    def test_healthcheck_pe_health(self) -> None:
        assert "/api/v1/health" in instructions(API, "HEALTHCHECK")[-1]

    def test_worker_pe_aceeasi_imagine(self) -> None:
        assert "arq montaro_api.worker.WorkerSettings" in API

    def test_fara_unelte_de_dezvoltare(self) -> None:
        assert "--no-dev" in API
        assert "--reload" not in API


class TestWeb:
    def test_runtime_pe_node_24_alpine(self) -> None:
        # Etapa finală e aplatizată din `trim`, care pornește de la node:24-alpine.
        froms = re.findall(r"^FROM (\S+)(?: AS (\S+))?", WEB, flags=re.M)
        assert froms == [
            ("node:24-alpine", "build"),
            ("node:24-alpine", "trim"),
            ("scratch", "runtime"),
        ]
        assert froms[-2:] == [("node:24-alpine", "trim"), ("scratch", "runtime")]
        assert "COPY --from=trim / /" in WEB

    def test_next_standalone(self) -> None:
        assert re.search(r"output:\s*'standalone'", NEXT_CONFIG)
        assert "outputFileTracingRoot" in NEXT_CONFIG
        assert "apps/web/.next/standalone" in WEB
        assert 'CMD ["node", "apps/web/server.js"]' in WEB


class TestDockerignore:
    @pytest.mark.parametrize("entry", ["**/node_modules", "**/.venv", "data/*", ".env"])
    def test_exclude(self, entry: str) -> None:
        assert entry in IGNORE

    def test_pastreaza_exemplele_si_readme_din_data(self) -> None:
        assert "!data/README.md" in IGNORE
        assert "!**/.env.example" in IGNORE


class TestWorkflow:
    job = WORKFLOW["jobs"]["docker-build"]
    on = WORKFLOW.get("on", WORKFLOW.get(True))

    def test_se_declanseaza_la_pr_pe_aplicatii_si_dockerfile_uri(self) -> None:
        paths = self.on["pull_request"]["paths"]
        for needed in ["apps/**", "infra/docker/**", "uv.lock", "pnpm-lock.yaml"]:
            assert needed in paths

    def test_bugete_de_marime(self) -> None:
        budgets = {
            item["image"]: item["budget_bytes"]
            for item in self.job["strategy"]["matrix"]["include"]
        }
        assert budgets == {"api": 600_000_000, "web": 250_000_000}

    def test_construieste_dockerfile_urile_si_nu_publica(self) -> None:
        for item in self.job["strategy"]["matrix"]["include"]:
            assert (ROOT / item["dockerfile"]).is_file()
        build = next(s for s in self.job["steps"] if "build-push-action" in s.get("uses", ""))
        assert build["with"]["push"] is False
        assert build["with"]["load"] is True

    def test_verifica_marimea_utilizatorul_si_healthcheck(self) -> None:
        text = "\n".join(str(step.get("run", "")) for step in self.job["steps"])
        assert "budget_bytes" in text
        assert "--entrypoint id" in text
        assert "Health.Status" in text
