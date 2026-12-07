"""Testează actualizarea automată a etichetelor din dependențe (issue-ul #62)."""

from pathlib import Path
from typing import Any

import pytest

from tools.deps_labels import update_labels as ul

ROOT = Path(__file__).resolve().parents[2]


def body(depends: str) -> str:
    return (
        "## Context\nceva\n\n## Legături\n"
        f"Epic: #17 | Depinde de: {depends} | Poate rula în paralel cu: #63, #29\n\n---\n_footer_\n"
    )


def issue(number: int, text: str | None, *labels: str) -> dict[str, Any]:
    return {"number": number, "body": text, "labels": [{"name": n} for n in labels]}


class TestParse:
    def test_lista_de_dependente(self) -> None:
        assert ul.parse_dependencies(body("#27, #28")) == [27, 28]

    def test_nimic_inseamna_fara_dependente(self) -> None:
        assert ul.parse_dependencies(body("nimic")) == []

    def test_depinde_de_la_sfarsitul_sectiunii(self) -> None:
        assert ul.parse_dependencies("## Legături\nDepinde de: #5 și #6\n") == [5, 6]

    def test_ignora_numerele_din_alte_campuri(self) -> None:
        assert ul.parse_dependencies(body("#27")) == [27]

    def test_fara_sectiune(self) -> None:
        assert ul.parse_dependencies("## Context\nDepinde de: #1\n") is None
        assert ul.parse_dependencies(None) is None
        assert ul.parse_dependencies("") is None


class TestDecide:
    def test_toate_inchise(self) -> None:
        assert ul.decide_label([1, 2], {1: "closed", 2: "closed"}) == "gata-de-lucru"

    def test_una_deschisa(self) -> None:
        assert ul.decide_label([1, 2], {1: "closed", 2: "open"}) == "blocat"

    def test_dependenta_necunoscuta_blocheaza(self) -> None:
        assert ul.decide_label([9], {}) == "blocat"

    def test_fara_dependente(self) -> None:
        assert ul.decide_label([], {}) == "gata-de-lucru"


class TestPlan:
    def test_deblocheaza_cand_se_inchide_ultima_dependenta(self) -> None:
        issues = [issue(10, body("#1, #2"), "blocat")]
        changes = ul.plan_changes(issues, {1: "closed", 2: "closed"})
        assert changes == [ul.Change(10, "gata-de-lucru", "blocat")]

    def test_redeschiderea_pune_inapoi_blocat(self) -> None:
        issues = [issue(10, body("#1"), "gata-de-lucru")]
        changes = ul.plan_changes(issues, {1: "open"})
        assert changes == [ul.Change(10, "blocat", "gata-de-lucru")]

    def test_fara_eticheta_se_adauga_fara_stergere(self) -> None:
        changes = ul.plan_changes([issue(10, body("nimic"), "tech")], {})
        assert changes == [ul.Change(10, "gata-de-lucru", None)]

    def test_eticheta_corecta_nu_produce_schimbare(self) -> None:
        assert ul.plan_changes([issue(10, body("#1"), "blocat")], {1: "open"}) == []

    def test_ambele_etichete_se_corecteaza(self) -> None:
        issues = [issue(10, body("#1"), "blocat", "gata-de-lucru")]
        assert ul.plan_changes(issues, {1: "open"}) == [ul.Change(10, "blocat", "gata-de-lucru")]

    def test_epic_si_issue_preluat_sunt_ignorate(self) -> None:
        issues = [
            issue(1, body("#99"), "epic"),
            issue(2, body("nimic"), "in-lucru"),
            issue(3, body("nimic"), "paul"),
        ]
        assert ul.plan_changes(issues, {}) == []

    def test_fara_legaturi_ramane_neschimbat_si_apare_in_log(self) -> None:
        logs: list[str] = []
        changes = ul.plan_changes([issue(7, "fără secțiune", "blocat")], {}, log=logs.append)
        assert changes == []
        assert any("#7" in line for line in logs)


class FakeApi:
    def __init__(self, open_issues: list[dict[str, Any]], closed: list[int]) -> None:
        self.open_issues = open_issues
        self.closed = [{"number": n, "labels": [], "body": ""} for n in closed]
        self.calls: list[tuple[str, str, dict[str, Any] | None]] = []

    def __call__(self, method: str, path: str, payload: dict[str, Any] | None) -> Any:
        self.calls.append((method, path, payload))
        if method == "GET":
            if "state=open" in path:
                return self.open_issues if "page=1" in path else []
            return self.closed if "page=1" in path else []
        return None

    @property
    def writes(self) -> list[tuple[str, str, dict[str, Any] | None]]:
        return [call for call in self.calls if call[0] != "GET"]


class TestRun:
    def make(self) -> FakeApi:
        return FakeApi(
            open_issues=[
                issue(10, body("#1"), "blocat"),
                issue(11, body("#2"), "gata-de-lucru"),
                {**issue(12, body("nimic")), "pull_request": {}},
            ],
            closed=[1],
        )

    def test_dry_run_nu_scrie(self) -> None:
        api = self.make()
        changes = ul.run(api, "o/r", dry_run=True)
        assert len(changes) == 2
        assert api.writes == []

    def test_aplica_schimbarile(self) -> None:
        api = self.make()
        ul.run(api, "o/r", dry_run=False)
        assert ("DELETE", "/repos/o/r/issues/10/labels/blocat", None) in api.writes
        assert ("POST", "/repos/o/r/issues/10/labels", {"labels": ["gata-de-lucru"]}) in api.writes
        assert ("POST", "/repos/o/r/issues/11/labels", {"labels": ["blocat"]}) in api.writes

    def test_pull_requesturile_sunt_sarite(self) -> None:
        api = self.make()
        ul.run(api, "o/r", dry_run=False)
        assert not any("/issues/12/" in path for _, path, _ in api.writes)

    def test_paginare(self) -> None:
        pages = {1: [issue(i, "") for i in range(1, 101)], 2: [issue(101, "")], 3: []}
        seen: list[str] = []

        def request(method: str, path: str, payload: dict[str, Any] | None) -> Any:
            seen.append(path)
            return pages[int(path.rsplit("page=", 1)[1])]

        assert len(ul.list_issues(request, "o/r", "open")) == 101
        assert len(seen) == 2


def test_main_fara_token(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    assert ul.main(["--dry-run"]) == 1
    assert "GITHUB_TOKEN" in capsys.readouterr().err


class TestWorkflow:
    text = (ROOT / ".github/workflows/deps-labels.yml").read_text(encoding="utf-8")

    def test_declansatoare(self) -> None:
        assert "closed, reopened, edited" in self.text
        assert '"0 4 * * *"' in self.text

    def test_permisiuni_minime_si_doar_github_token(self) -> None:
        assert "issues: write" in self.text
        assert "secrets.GITHUB_TOKEN" in self.text
        assert self.text.count("secrets.") == 1
