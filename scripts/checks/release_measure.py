# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Release: how light the release is, measured on its branch before `release_merge.py` merges it (#699).

The workflow `.github/workflows/footprint.yml` measures a copy and commits the numbers onto the release's pull request.
This starts it unless the newest run on the branch ended green and its numbers are on the pull request, or joins the
run already going (a second one would cancel it), and waits for its end. Numbers a red run committed do not count: the
workflow commits them before it checks how much they grew. It is imported by `release_merge.py` and runs with it
outside Claude Code's sandbox, where it may start that one workflow on the release's branch and read its runs, nothing
else.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from parsing import Json, Unparsed, parse_json
from tasks_board import Runner

WORKFLOW = "footprint.yml"
SUBJECT = "chore: the README shows how light the release is"  # the workflow's own SUBJECT, of the commit it makes
FIELDS = "databaseId,headSha,status,conclusion,url"
READS = 120  # of the measure's run, at most
SECONDS = 20  # the pause between two reads
DROPPED = "its branch was made again while the measure ran, so the numbers did not reach it"


@dataclass(frozen=True)
class Run:
    """One run of the measure as `gh run list` lists it; its conclusion is empty until it has ended."""

    number: int
    head: str
    status: str
    conclusion: str
    url: str


type Read = Run | Unparsed | None
"""The newest run of the measure: none when it never ran on the branch, or why it cannot be read."""


def run_of(row: Json) -> Run | Unparsed:
    """One listed run, or why it is not one."""
    fields = row if isinstance(row, dict) else {}
    number = fields.get("databaseId")
    texts = [text for name in FIELDS.split(",")[1:] if isinstance(text := fields.get(name), str)]
    if not isinstance(number, int) or len(texts) != 4:
        return Unparsed("gh listed a run without its id, commit, status, conclusion or link")
    return Run(number, *texts)


def newest(gh: Runner, branch: str) -> Read:
    """The newest run of the measure on the branch."""
    where = ["--workflow", WORKFLOW, "--branch", branch, "--event", "workflow_dispatch"]
    done = gh(["run", "list", *where, "--limit", "1", "--json", FIELDS])
    rows = parse_json(done.stdout)
    if isinstance(rows, Unparsed) or not isinstance(rows, list):
        return Unparsed(done.stderr.strip() or "gh gave no list")
    return run_of(rows[0]) if rows else None


def numbered(pull: dict[str, Json]) -> bool:
    """Whether the last commit of the pull request is the one the measure makes."""
    commits = pull.get("commits")
    last = commits[-1] if isinstance(commits, list) and commits else None
    return isinstance(last, dict) and last.get("messageHeadline") == SUBJECT


def reached(pull: dict[str, Json], head: str) -> bool:
    """Whether the numbers measured on the commit `head` are on the pull request: committed, or equal to its own."""
    return numbered(pull) or pull["headRefOid"] == head


def ended(read: Callable[[], Read], wait: Callable[[float], None], told: str) -> Run | Unparsed:
    """Wait for the run to end; the run, green or not, or why it is waited for no longer. `told` is the link already
    printed."""
    for done in range(READS):
        if done:
            wait(SECONDS)
        run = read()
        if run is None or isinstance(run, Unparsed):
            continue
        if run.url != told:
            print(f"Waiting for {run.url}", flush=True)
            told = run.url
        if run.status != "completed":
            continue
        if run.conclusion == "success":
            print(f"The measure ended green: {run.url}", flush=True)
        return run
    last = told or "its run was never listed"
    return Unparsed(f"gave up after {READS} reads of the measure, {SECONDS} s apart: {last}")


def refusal(pull: dict[str, Json], run: Run) -> str:
    """Why the pull request, read again once the run has ended, is not merged on that run; empty when it may be.

    A branch made again meanwhile is told apart from a red measure: the workflow's own push is refused on such a
    branch, so its run ends red too, and what helps then is another run of the release, not a look at the numbers.
    """
    if not reached(pull, run.head):
        return f"{DROPPED} ({run.url}); run the release again"
    return "" if run.conclusion == "success" else f"the measure ended {run.conclusion}: {run.url}"


def start(gh: Runner, branch: str) -> Unparsed | None:
    """Start the measure on the branch; why it did not start, or none."""
    done = gh(["workflow", "run", WORKFLOW, "--ref", branch])
    if done.returncode != 0:
        return Unparsed(f"gh could not start the measure: {done.stderr.strip()}")
    print(f"Started the measure of the release on {branch}; it takes about ten minutes.", flush=True)
    return None


def after(old: Run | None, run: Read) -> Read:
    """The run just read, or none while the one listed is still the `old` one, seen before the start."""
    return None if isinstance(run, Run) and old and run.number == old.number else run


def measure(gh: Runner, wait: Callable[[float], None], pull: dict[str, Json]) -> Run | Unparsed | None:
    """Measure the release unless the newest measure of its branch ended green and its numbers are on the pull request
    (none); the run once it has ended, green or not, or why the release is held before that."""
    branch = str(pull["headRefName"])
    run = newest(gh, branch)
    if isinstance(run, Unparsed):
        return Unparsed(f"could not read the measure's runs: {run.reason}")
    if run and run.status != "completed":
        print(f"A measure of the release is already running: waiting for {run.url}", flush=True)
        return ended(lambda: newest(gh, branch), wait, run.url)
    if run and run.conclusion == "success" and reached(pull, run.head):
        return None
    return start(gh, branch) or ended(lambda: after(run, newest(gh, branch)), wait, "")
