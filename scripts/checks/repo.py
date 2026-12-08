"""What every repository check shares: where the repository is, and how a check reports."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def report(findings: list[str], summary: str) -> int:
    """Each finding on stderr, the summary on stdout; the exit code is 1 when anything was found."""
    for line in findings:
        print(line, file=sys.stderr)
    print(summary)
    return 1 if findings else 0
