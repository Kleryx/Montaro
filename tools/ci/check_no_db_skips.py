"""Fail when pytest skipped tests because the test database was unreachable.

Locally those tests are skipped without `make dev`; in CI the database is a service, so a skip
means a broken setup that would otherwise pass unnoticed.
"""

import sys
import xml.etree.ElementTree as ET  # noqa: S405 - parses our own pytest report
from pathlib import Path

MARKER = "baza de test indisponibilă"


def db_skips(report: Path) -> list[str]:
    root = ET.parse(report).getroot()  # noqa: S314 - trusted file produced by pytest
    skipped = []
    for case in root.iter("testcase"):
        for skip in case.findall("skipped"):
            text = f"{skip.get('message', '')} {skip.text or ''}"
            if MARKER in text:
                skipped.append(f"{case.get('classname')}::{case.get('name')}")
    return skipped


def main(argv: list[str]) -> int:
    skipped = db_skips(Path(argv[1]))
    for name in skipped:
        print(f"::error::skipped without a database: {name}")
    return 1 if skipped else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
