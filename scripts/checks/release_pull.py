# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Release: which open pull request is release-please's, read before its measure and again after it (#714).

A push changes the release's branch, the measure's own among them, and GitHub can answer the pull request as it was
before for a moment: with the head or the commits of before, or not in the list at all. So every read of it is made a
few times, until its head is the one the branch itself has and its commits end there, and a release that is gone from
the list after its measure is told apart from none waiting: it was merged meanwhile, or it is said to be gone.
`release_merge.py` runs this with it outside Claude Code's sandbox, where it only reads: the open pull requests, the
release's branch and the release's own pull request.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from parsing import Json, Unparsed, parse_json
from release_workflow import merge_commit
from tasks_board import Runner
from workflow_runs import Pace

BRANCH = "release-please--branches--main"
LABEL = "autorelease: pending"
# release-please opens its pull request as the release app (release.yml), or as GitHub Actions when the app is not set.
BOTS = ("app/vikha-releases", "app/github-actions")
FIELDS = "number,headRefName,headRefOid,author,labels,body,commits"
LIST = ["pr", "list", "--state", "open", "--head", BRANCH, "--json", FIELDS]
HEAD = ["api", f"repos/{{owner}}/{{repo}}/git/ref/heads/{BRANCH}", "--jq", ".object.sha"]
READS = 6  # of the pull request, at most
SECONDS = 10  # the pause between two reads
AGAIN = "run the release again"  # what to do next after most refusals


@dataclass(frozen=True)
class Merged:
    """Nothing is left to merge now: the number of the release merged meanwhile, "" when none was waiting, and of the
    release pull request opened since, "" when none is."""

    number: str
    newer: str = ""


type Release = dict[str, Json] | Merged | Unparsed
"""The one release pull request, or that none is left to merge, or why it cannot be told."""


def is_release(pull: Json) -> bool:
    """Whether an open pull request is release-please's: its branch, its pending label, one of its bots as author."""
    if not isinstance(pull, dict):
        return False
    author, labels = pull.get("author"), pull.get("labels")
    names = [label.get("name") for label in labels if isinstance(label, dict)] if isinstance(labels, list) else []
    return (
        pull.get("headRefName") == BRANCH
        and isinstance(author, dict)
        and author.get("login") in BOTS
        and LABEL in names
        and isinstance(pull.get("number"), int)
        and isinstance(pull.get("headRefOid"), str)
        and bool(pull.get("headRefOid"))
    )


def open_release(gh: Runner) -> Release:
    """The one release pull request that is open; `Merged` with no number when none is."""
    read = gh(LIST)
    listed = parse_json(read.stdout)
    if isinstance(listed, Unparsed) or not isinstance(listed, list):
        return Unparsed(f"could not read the open pull requests: {read.stderr.strip() or 'gh gave no list'}")
    found = [pull for pull in listed if is_release(pull) and isinstance(pull, dict)]
    if len(found) > 1:
        return Unparsed(f"{len(found)} release pull requests are open, close the wrong one")
    return found[0] if found else Merged("")


def other_open(gh: Runner, number: str) -> str | Unparsed:
    """The number of a release pull request that is open and is not this one, which was merged; "" when none is, or why
    it cannot be told."""
    pull = open_release(gh)
    if isinstance(pull, Unparsed):
        return pull
    listed = str(pull["number"]) if isinstance(pull, dict) else ""
    return "" if listed == number else listed


def gone(gh: Runner, number: str, newer: str) -> Release:
    """What became of the release `number` that is no longer listed, `newer` being the one listed now, if any: it was
    merged, or it is only said to be gone."""
    commit = merge_commit(gh, number)
    if not isinstance(commit, Unparsed):
        return Merged(number, newer)
    now = f" (#{newer} is now)" if newer else ""
    return Unparsed(f"it is no longer listed among the open release pull requests{now}, and {commit.reason}")


def lag(gh: Runner, pull: dict[str, Json]) -> str:
    """How the pull request as listed lags behind its branch, in its head or in its commits, or why that cannot be
    told; "" when it does not."""
    read = gh(HEAD)
    head = read.stdout.strip()
    if read.returncode != 0 or not head:
        return f"could not read the head of its branch: {read.stderr.strip() or 'gh named no commit'}"
    if pull["headRefOid"] != head:
        return f"GitHub still shows its head as {pull['headRefOid']} while its branch is at {head}"
    commits = pull.get("commits")
    last = commits[-1] if isinstance(commits, list) and commits else None
    is_whole = isinstance(last, dict) and last.get("oid") == head
    return "" if is_whole else f"GitHub does not show its commits up to its head {head} yet"


def shown_as_its_branch(gh: Runner, number: str) -> Release:
    """One read of the release, of this number unless it is "": the pull request once its head is its branch's own and
    its last commit, `Merged` when none is left to merge, or what is not so yet."""
    pull = open_release(gh)
    if isinstance(pull, Unparsed):
        return pull
    listed = str(pull["number"]) if isinstance(pull, dict) else ""
    if number and listed != number:
        return gone(gh, number, listed)
    if isinstance(pull, Merged):
        return pull
    behind = lag(gh, pull)
    return Unparsed(behind) if behind else pull


def shown_release(gh: Runner, wait: Callable[[float], None], number: str = "") -> Release:
    """The release, read a few times at most until GitHub shows it as its branch is (`shown_as_its_branch`): the one
    open, or the one of this number once its measure has ended."""
    why = ""
    for seen in Pace(READS, SECONDS, wait).each(lambda: shown_as_its_branch(gh, number)):
        if not isinstance(seen, Unparsed):
            return seen
        why = seen.reason
    return Unparsed(f"gave up after {READS} reads of the release pull request, {SECONDS} s apart: {why}; {AGAIN}")
