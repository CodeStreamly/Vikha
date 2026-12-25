# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The checks the release script takes for restarted by its edit are the ones the workflow `commits` restarts.

`release_merge.RESTARTED` names jobs of `.github/workflows/commits.yml`, which is read as text: it must run on an
edited pull request, and nothing may rename, multiply, skip or delay the job whose name is the check's. Each variant
below is that file with one line changed in memory.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from itertools import takewhile

import pytest
import release_merge
from repo import ROOT

WORKFLOW = (ROOT / ".github/workflows/commits.yml").read_text(encoding="utf-8")
JOB = "  messages:\n"


@dataclass(frozen=True)
class Restarts:
    """What decides which checks an edit starts again: the events, the jobs, and the keys that change `messages`."""

    types: str
    jobs: tuple[str, ...]
    changing: tuple[str, ...]


EXPECTED = Restarts("[opened, edited, synchronize, reopened]", ("messages", "close-issues"), ())


def nested(lines: list[str], heading: str) -> list[str]:
    """The lines under a heading, blank lines and comments left out, up to the next line no deeper than it."""
    below = [line for line in lines[lines.index(heading) + 1 :] if line.strip() and not line.lstrip().startswith("#")]
    deeper = " " * (len(heading) - len(heading.lstrip()) + 1)
    return list(takewhile(lambda line: line.startswith(deeper), below))


def keys(lines: list[str]) -> tuple[str, ...]:
    """The keys of a block's first level."""
    depth = len(lines[0]) - len(lines[0].lstrip())
    return tuple(line.strip().split(":")[0] for line in lines if len(line) - len(line.lstrip()) == depth)


def restarts(workflow: str) -> Restarts:
    """The facts the release script relies on, as a workflow's text gives them."""
    lines = workflow.splitlines()
    types = nested(nested(lines, "on:"), "  pull_request:")
    jobs = nested(lines, "jobs:")
    changing = [key for key in keys(nested(jobs, "  messages:")) if key in {"name", "if", "strategy", "needs"}]
    return Restarts(types[0].strip().removeprefix("types: "), keys(jobs), tuple(changing))


def test_an_edit_restarts_the_one_job_the_release_script_names() -> None:
    assert release_merge.RESTARTED == ("messages",)
    assert restarts(WORKFLOW) == EXPECTED


@pytest.mark.parametrize(
    ("line", "changed", "found"),
    [
        ("opened, edited, ", "opened, ", replace(EXPECTED, types="[opened, synchronize, reopened]")),
        ("jobs:\n", "jobs:\n  titles:\n    steps: []\n", replace(EXPECTED, jobs=("titles", *EXPECTED.jobs))),
        ("  close-issues:\n", "  closing:\n", replace(EXPECTED, jobs=("messages", "closing"))),
        (JOB, JOB + "    strategy:\n      matrix: {}\n", replace(EXPECTED, changing=("strategy",))),
        (JOB, JOB + "    needs: close-issues\n", replace(EXPECTED, changing=("needs",))),
        (JOB, JOB + "    if: false\n", replace(EXPECTED, changing=("if",))),
        (JOB, JOB + "    name: Titles\n", replace(EXPECTED, changing=("name",))),
        (JOB, JOB + "  # Said here.\n    name: Titles\n", replace(EXPECTED, changing=("name",))),
        (JOB, JOB + "# Said here.\n    name: Titles\n", replace(EXPECTED, changing=("name",))),
    ],
)
def test_a_workflow_that_would_break_the_release_script_is_told_apart(line: str, changed: str, found: Restarts) -> None:
    assert WORKFLOW.count(line) == 1
    assert restarts(WORKFLOW.replace(line, changed)) == found
    assert found != EXPECTED
