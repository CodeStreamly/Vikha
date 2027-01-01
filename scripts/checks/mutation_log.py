# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the log of a mutation stage says went wrong.

The tests of a caught mutant print their failure into the log too, before the stage's own words, so the first line that
looks like an error is most often one of theirs. Told here, in this order: what `mutation_changed.py` names at the end
(a mutant no test caught, a file whose mutants no test runs, a file under its floor, a run that wrote no report), why
Stryker itself stopped (a red first run, with the tests that failed in it; a whole package's score under its threshold),
and the mutants Stryker lists for a whole package.

Standard library only: the run's report (`gate_report.py`) is written by a Python outside .venv.
"""

from __future__ import annotations

import re

from parsing import count, group, groups

STRYKER = re.compile(r"^\d\d:\d\d:\d\d \(\d+\) ([A-Z]+) ")  # a line of Stryker's own, and its level
VERDICT = re.compile(r"^mutation on changed lines: (\d+) failed", re.MULTILINE)
NAMED = re.compile(r"^\S+:\d+:\d+ \w+ (?:Survived|NoCoverage)\b", re.MULTILINE)
UNRUN = re.compile(r"^\S+: no test runs (?:its|any of the) (\d+) mutants$", re.MULTILINE)
WHY = re.compile(r"^\S+: (?:Stryker wrote no report and ended with -?\d+$|\d+ of \d+ breaks caught, its floor is )")
LISTED = re.compile(r"^\[(Survived|NoCoverage)\] (\w+)\n(\S+:\d+:\d+)$", re.MULTILINE)
SCORED = "Final mutation score "
FAILED_TEST = re.compile(r"^\t(?!\s*[✔✓])|^\s*[✖✘×]")  # under a red first run; a passed one may speak of errors too


def went_wrong(text: str) -> list[str]:
    """What the log says went wrong, the most telling first; nothing when the stage stopped without a word."""
    lines = text.splitlines()
    named = [line for line in lines if any(pattern.search(line) for pattern in (NAMED, UNRUN, WHY))]
    listed = [f"{place} {mutator} {status}" for status, mutator, place in groups(LISTED, text)]
    # the score of one piece of a change is no reason; a whole package's comes with the mutants listed
    return named + [line for line in stopped(lines) if listed or SCORED not in line] + listed


def stopped(lines: list[str]) -> list[str]:
    """Stryker's own errors, each followed by the failed tests it lists."""
    found: list[str] = []
    is_error = False
    for line in lines:
        own = STRYKER.match(line)
        is_error = group(own) in {"ERROR", "FATAL"} if own else is_error
        if is_error and (own or FAILED_TEST.search(line)):
            found.append(line)
    return found


def unrun(text: str) -> int:
    """How many mutants are in the files no test runs."""
    return sum(int(many) for (many,) in groups(UNRUN, text))


def uncaught(text: str) -> int:
    """How many mutants no test caught: the ones named or listed, and the ones no test runs."""
    return count(NAMED, text) + count(LISTED, text) + unrun(text)
