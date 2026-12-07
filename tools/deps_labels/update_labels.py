"""Pune pe fiecare issue deschis eticheta `gata-de-lucru` sau `blocat`, după dependențe.

Citește secțiunea „## Legături”, rândul „Depinde de: #N, #M” (sau „nimic”).
Rulează în workflow cu `GITHUB_TOKEN`; local: `--dry-run` nu face nicio cerere de scriere.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.request
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Any

READY = "gata-de-lucru"
BLOCKED = "blocat"
EPIC = "epic"
# Un issue preluat de un agent nu primește înapoi `gata-de-lucru` (CLAUDE.md).
TAKEN = frozenset({"in-lucru", "teo", "paul", "finalizat"})
API = "https://api.github.com"

_SECTION = re.compile(r"^## Legături[ \t]*\n(.*?)(?=^## |\Z)", re.S | re.M)
_DEPENDS = re.compile(r"Depinde de:\s*(.*?)(?:\||\n|$)", re.I)


def parse_dependencies(body: str | None) -> list[int] | None:
    """Numerele din „Depinde de:”; `[]` pentru „nimic”; `None` dacă nu există secțiunea."""
    if not body:
        return None
    section = _SECTION.search(body)
    if not section:
        return None
    line = _DEPENDS.search(section.group(1))
    if not line:
        return None
    return [int(n) for n in re.findall(r"#(\d+)", line.group(1))]


def decide_label(dependencies: Iterable[int], states: dict[int, str]) -> str:
    """`gata-de-lucru` dacă toate dependențele sunt închise, altfel `blocat`.

    O dependență necunoscută (nu e în `states`) se tratează ca deschisă.
    """
    if all(states.get(number) == "closed" for number in dependencies):
        return READY
    return BLOCKED


@dataclass(frozen=True)
class Change:
    number: int
    add: str
    remove: str | None


Request = Callable[[str, str, dict[str, Any] | None], Any]


def plan_changes(
    open_issues: list[dict[str, Any]],
    states: dict[int, str],
    log: Callable[[str], None] = print,
) -> list[Change]:
    changes: list[Change] = []
    for issue in open_issues:
        number = issue["number"]
        labels = {label["name"] for label in issue.get("labels", [])}
        if EPIC in labels or labels & TAKEN:
            continue
        dependencies = parse_dependencies(issue.get("body"))
        if dependencies is None:
            log(f"#{number}: fără secțiunea „Legături” sau fără „Depinde de”, lăsat neschimbat")
            continue
        wanted = decide_label(dependencies, states)
        other = BLOCKED if wanted == READY else READY
        if wanted in labels and other not in labels:
            continue
        changes.append(Change(number, wanted, other if other in labels else None))
    return changes


def apply_changes(changes: list[Change], request: Request, repo: str, dry_run: bool) -> None:
    for change in changes:
        removed = f" -{change.remove}" if change.remove else ""
        action = f"#{change.number}: +{change.add}{removed}"
        if dry_run:
            print(f"[dry-run] {action}")
            continue
        print(action)
        if change.remove:
            request("DELETE", f"/repos/{repo}/issues/{change.number}/labels/{change.remove}", None)
        request("POST", f"/repos/{repo}/issues/{change.number}/labels", {"labels": [change.add]})


def make_request(token: str) -> Request:
    def request(method: str, path: str, payload: dict[str, Any] | None) -> Any:
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(  # noqa: S310 - URL fix, https
            f"{API}{path}",
            data=data,
            method=method,
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "Content-Type": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=30) as response:  # noqa: S310
            raw = response.read()
        return json.loads(raw) if raw else None

    return request


def list_issues(request: Request, repo: str, state: str) -> list[dict[str, Any]]:
    """Toate issues (fără PR-uri), paginat."""
    issues: list[dict[str, Any]] = []
    page = 1
    while True:
        batch = request("GET", f"/repos/{repo}/issues?state={state}&per_page=100&page={page}", None)
        if not batch:
            break
        issues.extend(item for item in batch if "pull_request" not in item)
        if len(batch) < 100:
            break
        page += 1
    return issues


def run(request: Request, repo: str, dry_run: bool) -> list[Change]:
    open_issues = list_issues(request, repo, "open")
    closed_issues = list_issues(request, repo, "closed")
    states = {issue["number"]: "closed" for issue in closed_issues}
    states.update({issue["number"]: "open" for issue in open_issues})
    changes = plan_changes(open_issues, states)
    apply_changes(changes, request, repo, dry_run)
    return changes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="afișează fără să scrie")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", "Kleryx/Montaro"))
    args = parser.parse_args(argv)
    token = os.environ.get("GITHUB_TOKEN", "")
    if not token:
        print("Lipsește GITHUB_TOKEN.", file=sys.stderr)
        return 1
    run(make_request(token), args.repo, args.dry_run)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
