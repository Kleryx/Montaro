"""Verifică AGENTS.md, regulile de produs și șabloanele GitHub (issue-ul #20)."""

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
AGENTS = (ROOT / "AGENTS.md").read_text(encoding="utf-8")

SECTIONS = [
    "Ce este Montaro",
    "Cum lucrezi pe un issue",
    "Comenzi",
    "Structura",
    "Reguli de produs",
    "Reguli tehnice",
    "API",
    "Baza de date și migrații",
    "Puncte de extensie descoperite automat",
    "Traduceri",
    "Design și accesibilitate",
    "Teste",
]


def section(text: str, title: str) -> str:
    match = re.search(rf"^## {re.escape(title)}\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    assert match, f"lipsește secțiunea {title}"
    return match.group(1)


def makefile_targets() -> set[str]:
    targets: set[str] = set()
    for line in (ROOT / "Makefile").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_ .-]+):(?!=)", line)
        if match and not line.startswith("."):
            targets.update(match.group(1).split())
    return targets


def test_sections_in_order() -> None:
    assert re.findall(r"^## (.+)$", AGENTS, re.M) == SECTIONS


def test_make_targets_exist_or_are_planned() -> None:
    targets = makefile_targets()
    mentioned = 0
    for line in AGENTS.splitlines():
        for target in re.findall(r"`make ([a-z-]+)`", line):
            mentioned += 1
            assert target in targets or re.search(r"vine în issue-ul #\d+", line), (
                f"`make {target}` nu există în Makefile și nu e marcat „vine în issue-ul …”"
            )
    assert mentioned >= 11


def test_schema_example_compiles() -> None:
    body = section(AGENTS, "Baza de date și migrații")
    assert "MongoDB" in body
    match = re.search(r"```python\n(.*?)```", body, re.S)
    assert match, "lipsește exemplul de schema.py"
    code = match.group(1)
    namespace: dict[str, object] = {}
    exec(compile(code, "schema_example.py", "exec"), namespace)  # noqa: S102
    assert isinstance(namespace["VALIDATORS"], dict) and isinstance(namespace["INDEXES"], dict)
    assert set(namespace["INDEXES"]) <= set(namespace["VALIDATORS"])


def test_product_rules_doc() -> None:
    rules = (ROOT / "docs/produs/reguli.md").read_text(encoding="utf-8")
    parts = re.split(r"^## \d\. ", rules, flags=re.M)[1:]
    assert len(parts) == 6
    for part in parts:
        assert "- Corect:" in part and "- Greșit:" in part


@pytest.mark.parametrize(
    ("path", "headings"),
    [
        (
            ".github/pull_request_template.md",
            ["Issue", "Ce s-a schimbat", "Criterii bifate", "Comenzi rulate", "Limitări"],
        ),
        (
            ".github/ISSUE_TEMPLATE/task.md",
            ["Context", "Ce construiești", "Unde lucrezi", "Nu face", "Gata când", "Legături"],
        ),
    ],
)
def test_templates(path: str, headings: list[str]) -> None:
    text = (ROOT / path).read_text(encoding="utf-8")
    assert re.findall(r"^## (.+)$", text, re.M) == headings
