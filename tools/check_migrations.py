"""Check Alembic migrations: file names and exactly one head per branch.

Usage: python tools/check_migrations.py [versions_dir]
Exits with 0 when everything is fine, 1 otherwise (problems are printed).
"""

import ast
import re
import sys
from dataclasses import dataclass
from pathlib import Path

DEFAULT_DIR = Path(__file__).resolve().parents[1] / "apps/api/migrations/versions"
FILE_NAME = re.compile(r"^(0001_base|[a-z][a-z0-9_]*_\d{4}_[a-z0-9_]+)\.py$")


@dataclass
class Revision:
    file: str
    revision: str
    down: tuple[str, ...]
    branch_labels: tuple[str, ...]


def _strings(node: ast.expr | None) -> tuple[str, ...]:
    if node is None:
        return ()
    value = ast.literal_eval(node)
    if value is None:
        return ()
    if isinstance(value, str):
        return (value,)
    return tuple(str(v) for v in value)


def read_revision(path: Path) -> Revision:
    values: dict[str, ast.expr | None] = {}
    for stmt in ast.parse(path.read_text(encoding="utf-8")).body:
        if isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name):
            values[stmt.target.id] = stmt.value
        elif isinstance(stmt, ast.Assign):
            for target in stmt.targets:
                if isinstance(target, ast.Name):
                    values[target.id] = stmt.value
    revision = _strings(values.get("revision"))
    if len(revision) != 1:
        raise ValueError(f"{path.name}: lipsește `revision`")
    return Revision(
        file=path.name,
        revision=revision[0],
        down=_strings(values.get("down_revision")),
        branch_labels=_strings(values.get("branch_labels")),
    )


def check(versions_dir: Path) -> list[str]:
    problems: list[str] = []
    revisions: dict[str, Revision] = {}
    for path in sorted(versions_dir.glob("*.py")):
        if path.name == "__init__.py":
            continue
        if not FILE_NAME.match(path.name):
            problems.append(f"{path.name}: numele nu respectă `<modul>_NNNN_<descriere>.py`")
        try:
            rev = read_revision(path)
        except (ValueError, SyntaxError) as exc:
            problems.append(str(exc))
            continue
        if rev.revision in revisions:
            problems.append(f"{path.name}: revizia {rev.revision} apare de două ori")
        revisions[rev.revision] = rev

    referenced = {down for rev in revisions.values() for down in rev.down}
    for rev in revisions.values():
        for down in rev.down:
            if down not in revisions:
                problems.append(f"{rev.file}: down_revision {down} nu există")

    def branch_of(rev: Revision) -> str | None:
        seen: set[str] = set()
        current: Revision | None = rev
        while current is not None and current.revision not in seen:
            seen.add(current.revision)
            if current.branch_labels:
                return current.branch_labels[0]
            current = revisions.get(current.down[0]) if len(current.down) == 1 else None
        return None

    heads_by_branch: dict[str, list[str]] = {}
    for rev in revisions.values():
        if rev.revision in referenced:
            continue
        branch = branch_of(rev)
        if branch is None:
            problems.append(f"{rev.file}: head-ul {rev.revision} nu aparține niciunei ramuri")
            continue
        heads_by_branch.setdefault(branch, []).append(rev.revision)
    for branch, heads in sorted(heads_by_branch.items()):
        if len(heads) > 1:
            problems.append(
                f"ramura {branch} are {len(heads)} head-uri: {', '.join(sorted(heads))}"
            )
    return problems


def main(argv: list[str]) -> int:
    versions_dir = Path(argv[1]) if len(argv) > 1 else DEFAULT_DIR
    problems = check(versions_dir)
    for problem in problems:
        print(problem)
    if not problems:
        print("Migrațiile sunt în regulă.")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
