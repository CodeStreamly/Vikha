# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What `scripts/quality.sh` prints about a stage: a short count after it, and for a failed one its first error lines.

Each stage's tool writes its own log into `.quality-reports/`; this script reads one and gives back what a person
wants to see in the run's report without opening it: the last line that counts something (`12 passed`, `0 errors`,
`97 files already formatted`) as the stage's summary, and for a failed stage the first lines that name an error,
then a section at the end of the run with more of them and the log's path.

    python scripts/checks/stage_report.py summary <log>          the count, or nothing
    python scripts/checks/stage_report.py excerpt <log> <lines>  the first error lines, one per line
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from mutation_log import went_wrong
from parsing import decode
from stage_counts import Counts, counts, mutants

COLOR = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
COUNT = re.compile(
    r"\b\d+(?:\.\d+)?%?\s+(?:passed|failed|tests?|files?|errors?|problems?|clones?|issues?|findings?|modules?|"
    r"stages|warnings?|violations?|source files|already formatted|checked|dependencies|guard files|hooks|scripts|"
    r"tasks|entry points)\b"
    r"|\(\d+ / \d+\)"  # type-coverage: (typed / all)
    r"|ℹ tests \d+$|\bfonts: \d+"  # node --test's summary, the page build's fonts
    r"|\banswered \d{3}\b"  # the image's /health
    r"|^\s*Files:\s+\d+",  # tsc --extendedDiagnostics
    re.IGNORECASE,
)
ERROR = re.compile(  # a place in a file is `:3:1` after its name; after a digit it is a clock time, `15:05:04`
    r"error|fail|✘|✖|(?<!\d):\d+:\d+|refuse|not found|missing|differs|stale|over the|exceeds", re.IGNORECASE
)
WIDTH = 140


def lines_of(log: Path) -> list[str]:
    """The log's non-empty lines without colors, cut to a width a terminal shows."""
    raw = decode(log.read_bytes()) if log.is_file() else ""
    text = raw if isinstance(raw, str) else ""
    return [line.rstrip()[:WIDTH] for line in COLOR.sub("", text).splitlines() if line.strip()]


def is_mutation(log: Path) -> bool:
    """Is it the log of a mutation stage (`web:mutation-changed`, `mutation:web`)?"""
    return "mutation" in log.name


def counted(log: Path) -> Counts | None:
    """What the stage found and how much it checked; None for a log no reader knows."""
    text = "\n".join(lines_of(log))
    return mutants(text) if is_mutation(log) else counts(text)


def summary(log: Path) -> str:
    """The stage's counts in the words every stage shares (`0 failed · 978 tests checked`); for a log no reader
    knows, its last line that counts something, trimmed; "" when none does."""
    known = counted(log)
    if known is not None:
        return known.text()
    counting = [line.strip() for line in lines_of(log) if COUNT.search(line)]
    return counting[-1][:90] if counting else ""


def excerpt(log: Path, most: int) -> list[str]:
    """The first lines that name an error, or the log's first lines when none does; of a mutation stage what it says
    went wrong (`mutation_log.py`), or its last lines when it says nothing."""
    lines = lines_of(log)
    if is_mutation(log):
        return (went_wrong("\n".join(lines)) or lines[-most:])[:most]
    errors = [line for line in lines if ERROR.search(line)]
    return (errors or lines)[:most]


def main(argv: list[str]) -> int:
    """Print what the command asks for."""
    match argv[1:]:
        case ["summary", log]:
            print(summary(Path(log)))
        case ["excerpt", log, most] if most.isdigit():
            print("\n".join(excerpt(Path(log), int(most))))
        case _:
            print(__doc__, file=sys.stderr)
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
