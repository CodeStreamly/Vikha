# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Release: how light the release is, measured on its branch before `release_merge.py` merges it (#699, #714).

The workflow `.github/workflows/footprint.yml` measures a copy and commits the numbers onto the release's pull request.
This starts it unless the last measure of what the pull request holds ended green, or joins one that is going, whatever
commit that one measures (a second one would cancel it), and waits for its end (`workflow_runs.py`). A run started
moments ago may not be listed yet, so the runs are read a few times before one is started. Numbers a red run committed
do not count: the workflow commits them before it checks how much they grew. After the measure the pull request is
judged as GitHub shows it then (`release_pull.py`), and a run of another commit decides nothing about it. It runs with
`release_merge.py` outside Claude Code's sandbox, where it may start that one workflow on the release's branch and read
its runs, nothing else.
"""

from __future__ import annotations

from collections.abc import Callable

from parsing import Json, Unparsed
from release_pull import AGAIN, Merged, Release, shown_release
from tasks_board import Runner
from workflow_runs import GaveUp, Pace, Read, Run, ended, listed

WORKFLOW = "footprint.yml"
SUBJECT = "chore: the README shows how light the release is"  # the workflow's own SUBJECT, of the commit it makes
LISTED = 100  # runs read at once, at most: a re-run of an older one keeps that one's place among them
LOOKS = 3  # at the runs before one is started
LOOK_SECONDS = 10  # the pause between two looks
READS = 120  # of the measure's run, at most
SECONDS = 20  # the pause between two reads


def measures(gh: Runner, branch: str) -> list[Run] | Unparsed:
    """The runs of the measure on the branch, or why they cannot be read."""
    runs = listed(gh, LISTED, "--workflow", WORKFLOW, "--branch", branch, "--event", "workflow_dispatch")
    if isinstance(runs, Unparsed):
        return Unparsed(f"could not read the measure's runs: {runs.reason}; {AGAIN}")
    return runs


def last_measure(runs: list[Run], pull: dict[str, Json]) -> Run | None:
    """The run that counts for the pull request: one that is going, else of those that measured what it holds the one
    that started last; a re-run starts anew and keeps its place in the list."""

    def weight(run: Run) -> tuple[bool, str]:
        return run.is_going, run.started

    return max((run for run in runs if run.is_going or reached(pull, run.head)), key=weight, default=None)


def following(gh: Runner, branch: str, known: list[Run]) -> Callable[[], Read]:
    """The reads of the measure waited for, `known` being the runs of the last look: the one that was going then, or
    the one started since, and its own end though another started later; when another goes on, that one from there on.
    None while only runs that had ended before are listed. An old ended run that is listed only after the start passes
    for the one started and can end the wait too early; the next command then joins the right one."""
    followed = max(((run.started, run.number) for run in known if run.is_going), default=("", 0))[1]

    def weight(run: Run) -> tuple[bool, bool, str]:
        return run.is_going, run.number == followed, run.started

    def reading() -> Read:
        nonlocal followed
        runs = measures(gh, branch)
        if isinstance(runs, Unparsed):
            return runs
        counted = [run for run in runs if run.is_going or run not in known]
        last = max(counted, key=weight, default=None)
        if last and last.is_going:
            followed = last.number
        return last

    return reading


def reached(pull: dict[str, Json], head: str) -> bool:
    """Whether what was measured on the commit `head` is what the pull request holds: `head` is its head, or the commit
    just under it when that head is the commit of the numbers. GitHub can show a head its commits do not reach yet."""
    if pull["headRefOid"] == head:
        return True
    commits = pull.get("commits")
    ends = commits[-2:] if isinstance(commits, list) else []
    under, last = [end if isinstance(end, dict) else {} for end in ends] if len(ends) == 2 else ({}, {})
    is_head = last.get("oid") == pull["headRefOid"]
    return is_head and last.get("messageHeadline") == SUBJECT and under.get("oid") == head


def telling(read: Callable[[], Read], told: str) -> Callable[[], Read]:
    """The same read, which prints the link of a run when it first sees it; `told` is the link already printed."""
    links = {told}

    def reading() -> Read:
        run = read()
        if isinstance(run, Run) and run.url not in links:
            print(f"Waiting for {run.url}", flush=True)
            links.add(run.url)
        return run

    return reading


def waited(read: Callable[[], Read], wait: Callable[[float], None], told: str) -> Run | Unparsed:
    """Wait for the measure to end; its run, green or not, or why it is waited for no longer. `told` is the link
    already printed."""
    run = ended(telling(read, told), Pace(READS, SECONDS, wait))
    if isinstance(run, GaveUp):
        link = run.link or told
        on = " to go on waiting; cancel it on that page only if it hangs" if link else ""
        last = link or "its run was never listed"
        return Unparsed(f"gave up after {READS} reads of the measure, {SECONDS} s apart: {last}; {AGAIN}{on}")
    if run.conclusion == "success":
        print(f"The measure ended green: {run.url}", flush=True)
    return run


def red(run: Run) -> str:
    """That the measure did not end green, with its link; empty when it did."""
    return "" if run.conclusion == "success" else f"the measure ended {run.conclusion}: {run.url}"


def own_green(gh: Runner, pull: dict[str, Json]) -> Run | Unparsed | None:
    """The last measure of what the pull request holds when it is green, whatever run of another commit is going; none
    when there is none, or why the release is held: the runs cannot be read, or one of what it holds is still going,
    whose numbers can be there before it has checked them."""
    runs = measures(gh, str(pull["headRefName"]))
    if isinstance(runs, Unparsed):
        return runs
    own = last_measure([each for each in runs if not each.is_going or reached(pull, each.head)], pull)
    if own and own.is_going:
        return Unparsed(f"its own measure is still going: {own.url}; {AGAIN} to go on waiting")
    return own if own and measured_by(pull, own) else None


def refusal(gh: Runner, pulls: tuple[dict[str, Json], dict[str, Json]], run: Run) -> str:
    """Why the release is not merged once the run has ended, `pulls` being its pull request before and after; empty when
    it may be.

    A run that did not measure what the pull request holds now says nothing about it, green or red (the workflow's own
    push is refused on a branch made again, so its run ends red too): then the release's own green one decides. A green
    run that did measure it is enough, unless another of the same is going by now.
    """
    before, pull = pulls
    is_own = reached(pull, run.head)
    if is_own and red(run):
        step = AGAIN if run.conclusion == "cancelled" else f"read why on that page, then {AGAIN}"
        return f"{red(run)}; {step}"
    own = own_green(gh, pull)
    if isinstance(own, Unparsed):
        return own.reason
    if is_own:
        return ""
    if own:
        print(f"The release has its own green measure: {own.url}", flush=True)
        return ""
    if reached(before, run.head):
        dropped = "its branch was made again while the measure ran, so the numbers did not reach it"
        return f"{dropped} ({run.url}); {AGAIN}"
    return f"that run measured another commit ({run.url}), and this release has no green measure of its own; {AGAIN}"


def start(gh: Runner, branch: str) -> Unparsed | None:
    """Start the measure on the branch; why it did not start, or none."""
    done = gh(["workflow", "run", WORKFLOW, "--ref", branch])
    if done.returncode != 0:
        return Unparsed(f"gh could not start the measure: {done.stderr.strip()}; {AGAIN}")
    print(f"Started the measure of the release on {branch}; it takes about ten minutes.", flush=True)
    return None


def looked(gh: Runner, wait: Callable[[float], None], pull: dict[str, Json]) -> list[Run] | Unparsed:
    """The runs as the last look before a start shows them; the looks end at once when none is needed: a measure is
    going, a green one measured this pull request, or the runs cannot be read."""
    runs: list[Run] | Unparsed = []
    for runs in Pace(LOOKS, LOOK_SECONDS, wait).each(lambda: measures(gh, str(pull["headRefName"]))):
        if isinstance(runs, Unparsed):
            return runs
        last = last_measure(runs, pull)
        if last and (last.is_going or measured_by(pull, last)):
            return runs
    return runs


def measured_by(pull: dict[str, Json], run: Run) -> bool:
    """Whether this run, which has ended, is the green measure of what the pull request holds."""
    return run.conclusion == "success" and reached(pull, run.head)


def measure(gh: Runner, wait: Callable[[float], None], pull: dict[str, Json]) -> Run | Unparsed | None:
    """Measure the release unless its last measure ended green and is of what the pull request holds (none); the run
    once it has ended, green or not, or why the release is held before that."""
    branch = str(pull["headRefName"])
    runs = looked(gh, wait, pull)
    if isinstance(runs, Unparsed):
        return runs
    last = last_measure(runs, pull)
    if last and last.is_going:
        print(f"A measure of the release is already running: waiting for {last.url}", flush=True)
        return waited(following(gh, branch, runs), wait, last.url)
    if last and measured_by(pull, last):
        return None
    return start(gh, branch) or waited(following(gh, branch, runs), wait, "")


def measured_release(gh: Runner, wait: Callable[[float], None]) -> Release:
    """The one release pull request, measured first unless a green measure of what it holds is there, or that none is
    left to merge, or why it is not merged."""
    pull = shown_release(gh, wait)
    if not isinstance(pull, dict):
        return pull
    held = f"not merging #{pull['number']}: "
    run = measure(gh, wait, pull)
    if run is None:
        return pull
    if isinstance(run, Unparsed):
        return Unparsed(held + run.reason)
    seen = shown_release(gh, wait, str(pull["number"]))
    if isinstance(seen, Merged):
        return seen
    if isinstance(seen, Unparsed):
        return Unparsed(held + "; ".join(why for why in (red(run), seen.reason) if why))
    why = refusal(gh, (pull, seen), run)
    return Unparsed(held + why) if why else seen
