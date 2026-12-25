# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A run of a GitHub workflow as `gh` lists it, and the wait for its end.

The release command reads two workflows with it: the measure before the merge (`release_measure.py`) and the release's
own after it (`release_workflow.py`). It only reads and says nothing itself: which workflow it is, and what its end
means, is its caller's to say.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import dataclass

from parsing import Json, Unparsed, parse_json
from tasks_board import Runner

FIELDS = "databaseId,headSha,status,conclusion,url,startedAt"


@dataclass(frozen=True)
class Run:
    """One run of a workflow; its conclusion says nothing until it has ended. `started` is the moment its last attempt
    did, in the one form GitHub writes a moment in, so the later one sorts after."""

    number: int
    head: str
    status: str
    conclusion: str
    url: str
    started: str

    @property
    def is_going(self) -> bool:
        """Whether it has not ended: queued, waiting or running."""
        return self.status != "completed"


type Read = Run | Unparsed | None
"""One read of the run its caller waits for: none when that run is not listed, or why it cannot be read."""


@dataclass(frozen=True)
class Pace:
    """How long something is waited for: so many reads at most, with a pause of so many seconds between two."""

    reads: int
    seconds: int
    wait: Callable[[float], None]

    def each[Answer](self, read: Callable[[], Answer]) -> Iterator[Answer]:
        """What `read` gives, read after read, as often as something is waited for."""
        for done in range(self.reads):
            if done:
                self.wait(self.seconds)
            yield read()


@dataclass(frozen=True)
class GaveUp:
    """A run that had not ended at the last read: that read, and the link of the run last seen, if any was."""

    last: Read
    link: str


def run_of(row: Json) -> Run | Unparsed:
    """One listed run, or why it is not one."""
    fields = row if isinstance(row, dict) else {}
    number = fields.get("databaseId")
    texts = [text for name in FIELDS.split(",")[1:] if isinstance(text := fields.get(name), str)]
    if not isinstance(number, int) or len(texts) != 5:
        return Unparsed("gh listed a run without its id, commit, status, conclusion, link or start")
    return Run(number, *texts)


def listed(gh: Runner, most: int, *which: str) -> list[Run] | Unparsed:
    """The runs that these options of `gh run list` choose (the workflow, the branch, the commit), so many at most, or
    why they cannot be read: one that is not a run hides what it is. gh documents no order; this relies on the limit
    leaving out the older ones."""
    done = gh(["run", "list", *which, "--limit", str(most), "--json", FIELDS])
    rows = parse_json(done.stdout)
    if isinstance(rows, Unparsed) or not isinstance(rows, list):
        return Unparsed(done.stderr.strip() or "gh gave no list")
    runs: list[Run] = []
    for row in rows:
        run = run_of(row)
        if isinstance(run, Unparsed):
            return run
        runs.append(run)
    return runs


def newest(gh: Runner, *which: str) -> Read:
    """The first run gh lists of those that these options choose, relied on to be the newest, as in `listed`."""
    runs = listed(gh, 1, *which)
    if isinstance(runs, Unparsed):
        return runs
    return runs[0] if runs else None


def ended(read: Callable[[], Read], pace: Pace) -> Run | GaveUp:
    """Wait for the run to end, over every read that lists none or fails; the run, green or not, once it has."""
    last: Read = None
    link = ""
    for last in pace.each(read):
        if isinstance(last, Run):
            if not last.is_going:
                return last
            link = last.url
    return GaveUp(last, link)
