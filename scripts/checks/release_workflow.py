# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Release: whether the workflow `release`, which a merge into main starts, has ended green (#628).

`.github/workflows/release.yml` tags the release, publishes it and builds its image. `release_merge.py` waits for it
here before it removes the night branches, and runs this with it outside Claude Code's sandbox, where it only reads:
the merged pull request and that workflow's runs on main.
"""

from __future__ import annotations

from collections.abc import Callable

from parsing import Json, Unparsed, parse_json
from tasks_board import Runner
from workflow_runs import GaveUp, Pace, Read, Run, ended, newest

RUNS = ("--workflow", "release", "--branch", "main")
READS = 60  # of the workflow's run, at most
SECONDS = 10  # the pause between two reads


def viewed(gh: Runner, number: str, field: str) -> tuple[Json, str]:
    """This field of the pull request as gh gives it, None when it gives none, and gh's own words in brackets."""
    done = gh(["pr", "view", number, "--json", field])
    seen, said = parse_json(done.stdout), done.stderr.strip()
    return seen.get(field) if isinstance(seen, dict) else None, f" ({said})" if said else ""


def merge_commit(gh: Runner, number: str) -> str | Unparsed:
    """The commit on main that merged this pull request, or that gh does not name one yet."""
    merged, said = viewed(gh, number, "mergeCommit")
    commit = merged.get("oid") if isinstance(merged, dict) else None
    if isinstance(commit, str) and commit:
        return commit
    return Unparsed(f"gh did not name the merge commit of #{number}{said}")


def is_merged(gh: Runner, number: str) -> bool | Unparsed:
    """Whether GitHub shows this pull request as merged, or that gh does not name its state."""
    state, said = viewed(gh, number, "state")
    return state == "MERGED" if state else Unparsed(f"gh did not name the state of #{number}{said}")


def run_after(gh: Runner, number: str) -> Read:
    """The workflow's run on the commit that merged this pull request, or its newest run on main when no number is
    given."""
    commit = merge_commit(gh, number) if number else ""
    if isinstance(commit, Unparsed):
        return commit
    run = newest(gh, *RUNS, *(["--commit", commit] if commit else []))
    if isinstance(run, Unparsed):
        return Unparsed(f"gh gave no answer about it ({run.reason})")
    return run if run and commit in ("", run.head) else None


def unended(run: GaveUp) -> str:
    """What the last read said of a run that did not end, with the link of the run last seen."""
    if isinstance(run.last, Unparsed):
        said = run.last.reason
    else:
        said = f"it is {run.last.status}" if isinstance(run.last, Run) else "it is not listed"
    return f"{said}: {run.link}" if run.link else said


def not_green(gh: Runner, wait: Callable[[float], None], number: str) -> str:
    """Wait for the workflow's run (`run_after`) to end; why it does not count as green, "" once it is."""
    run = ended(lambda: run_after(gh, number), Pace(READS, SECONDS, wait))
    if isinstance(run, GaveUp):
        return f"gave up after {READS} reads of the release workflow's run, {SECONDS} s apart: {unended(run)}"
    return "" if run.conclusion == "success" else f"the release workflow ended {run.conclusion}: {run.url}"
