# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How many problems a stage's log names and how much the stage checked, in the same words for every stage.

Each tool counts in its own words (`Tests  284 passed (284)`, `Files: 392`, `(500 / 500) 100.00%`). A reader per
tool turns them into one shape, so `scripts/quality.sh` prints every stage as `(<found> · <checked>)` and
`.quality-reports/report.json` carries the same numbers. A log no reader knows gets no counts: the report then shows
its last counting line as it is (`stage_report.summary`).
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass

from mutation_log import SCORED, VERDICT, uncaught, unrun
from parsing import count, firsts, groups


@dataclass(frozen=True)
class Counts:
    """What a stage found and what it looked at: `found` of `problem`, out of `checked` of `unit`."""

    found: int
    problem: str
    checked: int | None = None
    unit: str = ""

    def text(self) -> str:
        """`0 failed · 978 tests checked`, or only the found part when nothing was counted as checked."""
        found = f"{self.found} {self.problem}"
        return found if self.checked is None else f"{found} · {self.checked} {self.unit} checked"


Reader = Callable[[tuple[str, ...], str], Counts]
FINDING_LINE = re.compile(r"^\S+:\d+", re.MULTILINE)


def number(text: str) -> int:
    """A count from a regular-expression group: 0 for a group that did not take part."""
    return int(text) if text.isdigit() else 0


def first(pattern: str, text: str) -> int:
    """The number in the first group of the last match of `pattern` in `text`, else 0."""
    found = groups(re.compile(pattern, re.MULTILINE), text)
    return number(found[-1][0]) if found else 0


def total(pattern: re.Pattern[str], text: str) -> int:
    """The numbers in the first group of every match of `pattern` in `text`, added up."""
    return sum(number(found) for found in firsts(pattern, text))


def coverage(_: tuple[str, ...], text: str) -> Counts:
    """type-coverage prints `(typed / all)` once per project it checks: the untyped of all of them."""
    pairs = [(number(typed), number(every)) for typed, every in groups(re.compile(r"\((\d+) / (\d+)\)"), text)]
    untyped = sum(every - typed for typed, every in pairs)
    return Counts(untyped, "untyped", sum(every for _, every in pairs), "identifiers")


def fallow(_: tuple[str, ...], text: str) -> Counts:
    """fallow says `No issues found` or counts its issues; its entry points are what it walked from."""
    clean = re.search(r"No (?:issues|code duplication) found", text) is not None
    found = 0 if clean else max(first(r"(\d+) (?:issues?|clone groups?)\b", text), 1)
    return Counts(found, "issues", first(r"(\d+) entry points detected", text) or None, "entry points")


PYTEST = re.compile(r"^=*\s*(?:(\d+) failed)?(?:, )?(?:(\d+) passed)?(?:, [^\n]*)? in [\d.]+s", re.MULTILINE)


def pytest_runs(_: tuple[str, ...], text: str) -> Counts:
    """Every pytest summary in the log added up: a stage may run pytest more than once."""
    runs = [parts for parts in groups(PYTEST, text) if any(parts)]
    failed = sum(number(parts[0]) for parts in runs)
    return Counts(failed, "failed", failed + sum(number(parts[1]) for parts in runs), "tests")


ON_LINES = re.compile(r"^\S+: on the changed lines (.+)$", re.MULTILINE)
TRIED = re.compile(r"(\d+) (?:Killed|Survived|NoCoverage|Timeout)\b")
MADE = re.compile(r"Instrumented \d+ source file\(s\) with (\d+) mutant\(s\)")


def mutants(text: str) -> Counts:
    """A mutation stage: the mutants no test caught, of those the check says were tried, or of those Stryker made. One
    that failed with no such mutant says how many failures it names, and one that stopped before its verdict is one.
    No entry of READERS: the stage is known by its name (`stage_report.counted`), since a log may quote another's."""
    alive, verdict = uncaught(text), groups(VERDICT, text)
    failed = number(verdict[-1][0]) if verdict else int(SCORED not in text)
    if failed and not alive:
        return Counts(failed, "failed")
    tried = total(TRIED, "\n".join(firsts(ON_LINES, text))) + unrun(text)
    return Counts(alive, "not caught", tried or total(MADE, text), "mutants")


READERS: list[tuple[re.Pattern[str], Reader]] = [
    (PYTEST, pytest_runs),  # pytest -q: `2 failed, 976 passed in 61.2s`
    (  # Vitest: `Tests  2 failed | 282 passed (284)`
        re.compile(r"^\s*Tests\s+(?:(\d+) failed)?[^(\n]*\((\d+)\)", re.MULTILINE),
        lambda g, _: Counts(number(g[0]), "failed", number(g[1]), "tests"),
    ),
    (  # node --test: `ℹ tests 233` and `ℹ fail 0`
        re.compile(r"^ℹ tests (\d+)", re.MULTILINE),
        lambda g, text: Counts(first(r"^ℹ fail (\d+)", text), "failed", number(g[0]), "tests"),
    ),
    (  # tsc --extendedDiagnostics: `Files: 392`; each error is `error TS2322:`
        re.compile(r"^\s*Files:\s+(\d+)", re.MULTILINE),
        lambda g, text: Counts(count(re.compile(r"error TS\d+"), text), "errors", number(g[0]), "files"),
    ),
    (  # our ESLint count formatter: `61 files linted, 0 problems`
        re.compile(r"(\d+) files? linted, (\d+) problems?"),
        lambda g, _: Counts(number(g[1]), "problems", number(g[0]), "files"),
    ),
    (re.compile(r"\(\d+ / \d+\)"), coverage),
    (  # dependency-cruiser: `(81 modules, 204 dependencies cruised)`, `✘ 3 dependency violations`
        re.compile(r"(\d+) modules, \d+ dependencies cruised"),
        lambda g, text: Counts(first(r"(\d+) dependency violations", text), "violations", number(g[0]), "modules"),
    ),
    (  # jscpd: `Found 0 clones.` under a table whose `Total:` row starts with the file count
        re.compile(r"Found (\d+) clones"),
        lambda g, text: Counts(number(g[0]), "clones", first(r"Total:\s*│\s*(\d+)", text) or None, "files"),
    ),
    (re.compile(r"No (?:issues|code duplication) found|entry points detected"), fallow),
    (  # mypy: `Success: no issues found in 105 source files`, `Found 3 errors in 1 file (checked 105 source files)`
        re.compile(r"(?:Found (\d+) errors? in \d+ files? \(checked |no issues found in )(\d+) source files"),
        lambda g, _: Counts(number(g[0]), "errors", number(g[1]), "files"),
    ),
    (  # ruff format --check: `1 file would be reformatted, 104 files already formatted`
        re.compile(r"(?:(\d+) files? would be reformatted, )?(\d+) files? already formatted"),
        lambda g, _: Counts(number(g[0]), "unformatted", number(g[0]) + number(g[1]), "files"),
    ),
    (  # ruff check, with the stage's own file count after it
        re.compile(r"^(\d+) files checked$", re.MULTILINE),
        lambda g, text: Counts(first(r"^Found (\d+) errors?", text), "errors", number(g[0]), "files"),
    ),
    (re.compile(r"^Found (\d+) errors?\.", re.MULTILINE), lambda g, _: Counts(number(g[0]), "errors")),
    (  # prettier, with the stage's own file count after it
        re.compile(r"(\d+) files given to prettier"),
        lambda g, _: Counts(0, "unformatted", number(g[0]), "files"),
    ),
    (re.compile(r"Code style issues found in (\d+) files?"), lambda g, _: Counts(number(g[0]), "unformatted")),
    (  # scripts/checks/lint_shell.sh: `lint:shell: 11 scripts`; each finding names its SC code
        re.compile(r"lint:shell: (\d+) scripts"),
        lambda g, text: Counts(count(re.compile(r"\bSC\d{4}\b"), text), "findings", number(g[0]), "scripts"),
    ),
    (  # scripts/checks/public_ready.py: `151 files, 9 commits: 61 findings before going public`
        re.compile(r"(\d+) files, (\d+) commits: (\d+) findings"),
        lambda g, _: Counts(number(g[2]), "findings", number(g[0]) + number(g[1]), "files and commits"),
    ),
    (  # our checks: `424 files, 0 swallowed errors`
        re.compile(r"^(\d+) ([a-z][a-z ]*?), (\d+) ([^\n]+)$", re.MULTILINE),
        lambda g, _: Counts(number(g[2]), g[3], number(g[0]), g[1]),
    ),
    (  # our checks: `29 hooks, the table is current`
        re.compile(r"^(\d+) (hooks), the \w+ is current", re.MULTILINE),
        lambda g, _: Counts(0, "stale", number(g[0]), g[1]),
    ),
    (  # scripts/checks/size.py: `424 files measured`; each finding starts `path:line`
        re.compile(r"^(\d+) files measured", re.MULTILINE),
        lambda g, text: Counts(count(FINDING_LINE, text), "over a limit", number(g[0]), "files"),
    ),
    (
        re.compile(r"^(\d+) dependencies outside the catalogs", re.MULTILINE),
        lambda g, _: Counts(number(g[0]), "outside the catalogs"),
    ),
    (  # the page's build: `dist: ... | fonts: 56`
        re.compile(r"\bfonts: (\d+)"),
        lambda g, text: Counts(count(re.compile(r"\berror\b", re.IGNORECASE), text), "errors", number(g[0]), "fonts"),
    ),
]


def counts(text: str) -> Counts | None:
    """The counts of the first reader that knows this log, from the last place it counts; None when none does."""
    for pattern, read in READERS:
        found = [parts for parts in groups(pattern, text) if any(parts) or not pattern.groups]
        if found:
            return read(found[-1], text)
    return None
