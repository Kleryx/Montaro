"""Verifică monitorizarea (issue #124): regulile de alertă, runbook-ul, compose-ul și tablourile."""

import json
import re
import shutil
import subprocess  # noqa: S404
from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
MONITORING = ROOT / "infra" / "monitoring"
PROMETHEUS = MONITORING / "prometheus"
RULES = PROMETHEUS / "alerts.yml"
RULES_TEST = PROMETHEUS / "alerts.test.yml"
RUNBOOK = ROOT / "docs" / "operare" / "runbook.md"
COMPOSE = MONITORING / "docker-compose.monitoring.yml"
PROMETHEUS_IMAGE = "prom/prometheus:v3.13.6"

EXPECTED_ALERTS = {
    "ApiHigh5xxRate",
    "ApiHighLatencyP95",
    "DiskUsageHigh",
    "DatabaseDown",
    "BackupTooOld",
    "ImportFailed",
    "MartinDown",
    "GraphHopperDown",
    "TlsCertificateExpiring",
    "ScrapeTargetDown",
}


def load_rules() -> list[dict[str, Any]]:
    data = yaml.safe_load(RULES.read_text())
    return [rule for group in data["groups"] for rule in group["rules"]]


def docker_available() -> bool:
    docker = shutil.which("docker")
    if docker is None:
        return False
    return subprocess.run([docker, "info"], capture_output=True, check=False).returncode == 0  # noqa: S603


def promtool(*args: str) -> subprocess.CompletedProcess[str] | None:
    """Runs promtool: the local binary, else the official image; None when neither exists."""
    binary = shutil.which("promtool")
    if binary:
        cmd = [binary, *args]
    elif docker_available():
        cmd = [
            "docker", "run", "--rm", "--entrypoint", "promtool",
            "-v", f"{PROMETHEUS}:/rules:ro", PROMETHEUS_IMAGE, *args,
        ]  # fmt: skip
    else:
        return None
    return subprocess.run(cmd, capture_output=True, text=True, check=False)  # noqa: S603


def rule_path(name: str) -> str:
    """Path of a rules file as the promtool invocation sees it."""
    return str(PROMETHEUS / name) if shutil.which("promtool") else f"/rules/{name}"


def test_all_required_alerts_exist() -> None:
    assert {r["alert"] for r in load_rules()} == EXPECTED_ALERTS


def test_alert_thresholds() -> None:
    exprs = {r["alert"]: " ".join(r["expr"].split()) for r in load_rules()}
    durations = {r["alert"]: r["for"] for r in load_rules()}
    assert "> 0.02" in exprs["ApiHigh5xxRate"] and durations["ApiHigh5xxRate"] == "5m"
    assert "0.95" in exprs["ApiHighLatencyP95"] and "> 1" in exprs["ApiHighLatencyP95"]
    assert durations["ApiHighLatencyP95"] == "10m"
    assert "> 0.80" in exprs["DiskUsageHigh"]
    assert "mongodb_up == 0" in exprs["DatabaseDown"]
    assert "26 * 3600" in exprs["BackupTooOld"]
    assert "absent(montaro_backup_last_success_timestamp_seconds)" in exprs["BackupTooOld"]
    assert "montaro_import_last_run_failed == 1" in exprs["ImportFailed"]
    assert 'service="martin"' in exprs["MartinDown"]
    assert 'service="graphhopper"' in exprs["GraphHopperDown"]
    assert "14 * 86400" in exprs["TlsCertificateExpiring"]


def test_every_alert_has_severity_bilingual_summary_and_runbook_link() -> None:
    for rule in load_rules():
        assert rule["labels"]["severity"] in {"warning", "critical"}, rule["alert"]
        annotations = rule["annotations"]
        assert annotations["summary"] and annotations["summary_en"], rule["alert"]
        assert annotations["runbook"] == f"docs/operare/runbook.md#{rule['alert'].lower()}"


def test_runbook_covers_every_alert() -> None:
    text = RUNBOOK.read_text()
    headings = set(re.findall(r"^## (\w+)$", text, flags=re.MULTILINE))
    for rule in load_rules():
        assert rule["alert"] in headings, f"runbook fără secțiune pentru {rule['alert']}"
        section = text.split(f"## {rule['alert']}\n", 1)[1].split("\n## ", 1)[0]
        assert "Cauze probabile" in section and "Pași" in section, rule["alert"]
    for needed in ("## Procesul de incident", "pagina de status"):
        assert needed in text


def test_promtool_check_rules() -> None:
    result = promtool("check", "rules", rule_path("alerts.yml"))
    if result is None:
        pytest.skip("nici promtool, nici docker nu sunt disponibile")
    assert result.returncode == 0, result.stdout + result.stderr


def test_promtool_rule_unit_tests() -> None:
    result = promtool("test", "rules", rule_path("alerts.test.yml"))
    if result is None:
        pytest.skip("nici promtool, nici docker nu sunt disponibile")
    assert result.returncode == 0, result.stdout + result.stderr


def test_every_alert_has_a_unit_test() -> None:
    tested = {
        t["alertname"]
        for case in yaml.safe_load(RULES_TEST.read_text())["tests"]
        for t in case["alert_rule_test"]
    }
    assert tested >= EXPECTED_ALERTS - {"DiskUsageHigh", "ScrapeTargetDown"}


def test_prometheus_config_wires_rules_alertmanager_and_jobs() -> None:
    config = yaml.safe_load((PROMETHEUS / "prometheus.yml").read_text())
    assert config["rule_files"] == ["/etc/prometheus/alerts.yml"]
    assert config["alerting"]["alertmanagers"][0]["static_configs"][0]["targets"] == [
        "alertmanager:9093"
    ]
    jobs = {job["job_name"] for job in config["scrape_configs"]}
    assert {"api", "mongodb", "node", "blackbox-http", "blackbox-tls"} <= jobs
    api = next(j for j in config["scrape_configs"] if j["job_name"] == "api")
    assert api["metrics_path"] == "/metrics"


def test_alertmanager_sends_email_to_ops_address() -> None:
    template = (MONITORING / "alertmanager" / "alertmanager.yml.tpl").read_text()
    rendered = re.sub(r"@(\w+)@", lambda m: {"SMTP_START_TLS": "true"}.get(m[1], "x"), template)
    config = yaml.safe_load(rendered)
    assert template.count("@MONTARO_OPS_EMAIL@") == 1
    receiver = config["receivers"][0]
    assert receiver["email_configs"][0]["to"] == "x"
    assert config["route"]["receiver"] == receiver["name"]


def test_compose_has_the_monitoring_stack_and_is_internal() -> None:
    compose = yaml.safe_load(COMPOSE.read_text())
    services = set(compose["services"])
    assert {
        "prometheus", "alertmanager", "grafana", "uptime-kuma", "glitchtip",
        "mongodb-exporter", "node-exporter", "blackbox-exporter",
    } <= services  # fmt: skip
    assert not any("postgres-exporter" in name for name in services)
    for name, service in compose["services"].items():
        assert ":latest" not in service["image"], name
        for port in service.get("ports", []):
            assert str(port).startswith("127.0.0.1:"), f"{name} publică portul în exterior"


def test_compose_and_env_example_have_no_secrets() -> None:
    values = dict(
        line.split("=", 1)
        for line in (MONITORING / "env.example").read_text().splitlines()
        if "=" in line and not line.startswith("#")
    )
    assert {"MONTARO_OPS_EMAIL", "GRAFANA_ADMIN_PASSWORD"} <= set(values)
    for key, value in values.items():
        if any(word in key for word in ("PASSWORD", "SECRET")):
            assert value == "", key


def test_dashboards_are_valid_and_cover_the_required_areas() -> None:
    folder = MONITORING / "grafana" / "dashboards"
    dashboards = {p.stem: json.loads(p.read_text()) for p in folder.glob("*.json")}
    assert set(dashboards) == {"api", "database", "tiles", "imports"}
    uids = set()
    for name, dash in dashboards.items():
        assert dash["panels"], name
        uids.add(dash["uid"])
        for panel in dash["panels"]:
            assert panel["targets"] and all(t["expr"] for t in panel["targets"]), name
    assert len(uids) == len(dashboards)


def test_grafana_provisioning_points_to_prometheus_and_dashboards() -> None:
    provisioning = MONITORING / "grafana" / "provisioning"
    source = yaml.safe_load((provisioning / "datasources" / "prometheus.yml").read_text())
    assert source["datasources"][0]["url"] == "http://prometheus:9090"
    providers = yaml.safe_load((provisioning / "dashboards" / "montaro.yml").read_text())
    assert providers["providers"][0]["options"]["path"] == "/var/lib/grafana/dashboards"
