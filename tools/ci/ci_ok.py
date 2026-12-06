"""Gate for the `ci-ok` job: every needed job succeeded or was skipped on purpose.

Reads the `needs` context as JSON from the NEEDS environment variable.
"""

import json
import os
import sys

ALLOWED = frozenset({"success", "skipped"})


def failures(needs: dict[str, dict[str, object]]) -> list[str]:
    problems = []
    for job, info in sorted(needs.items()):
        result = str(info.get("result"))
        if result not in ALLOWED:
            problems.append(f"{job}: {result}")
    # A skipped change detection would skip everything: never accept it.
    if needs.get("changes", {}).get("result") != "success":
        problems.append("changes: the change detection job did not succeed")
    return sorted(set(problems))


def main() -> int:
    needs = json.loads(os.environ.get("NEEDS", "{}"))
    problems = failures(needs)
    for problem in problems:
        print(f"::error::{problem}")
    if problems:
        return 1
    print("All jobs passed or were skipped on purpose.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
