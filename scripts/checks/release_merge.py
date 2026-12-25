# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Release: merge release-please's open pull request, the one pull request an agent merges.

release-please keeps one release pull request open on the branch `release-please--branches--main`, labelled
`autorelease: pending`; merging it makes the `release` workflow tag the release, publish it and build its image
(`.github/workflows/release.yml`). This merges that pull request and nothing else: the branch, the label and the bot as
author must all match, a squash merge as release-please advises, at the head commit that was read
(`--match-head-commit`), so a commit pushed onto it meanwhile stops the merge. Before that it rewrites the pull
request's text when the text would close issues (`referring`), and waits for the required checks: an edit starts them
again, and GitHub refuses a merge while one runs. A red check, or one not green at the last read, stops it. Before all
of that, a branch that does not hold the numbers of a green measure of this release is measured, and a measure that is
not green stops the release (`release_measure.py`). Runs outside Claude Code's sandbox (`.claude/settings.json` →
`sandbox.excludedCommands`), in this exact form, from the repository's root:

    .venv/bin/python scripts/checks/release_merge.py
"""

from __future__ import annotations

import re
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass

from parsing import Json, Unparsed, parse_json
from release_measure import measure, refusal
from tasks_board import Runner, command

BRANCH = "release-please--branches--main"
LABEL = "autorelease: pending"
# release-please opens its pull request as the release app (release.yml), or as GitHub Actions when the app is not set.
BOTS = ("app/vikha-releases", "app/github-actions")
FIELDS = "number,headRefName,headRefOid,author,labels,body,commits"
LIST = ["pr", "list", "--state", "open", "--head", BRANCH, "--json", FIELDS]
CLOSING_WORD = re.compile(r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b(\s+\[?#\d)", re.IGNORECASE)
GREEN = ("pass", "skipping")
RED = ("fail", "cancel")
# The required checks an edit of the pull request's text starts again: jobs of .github/workflows/commits.yml, whose
# pull_request types list `edited`.
RESTARTED = ("messages",)
NONE_LISTED = re.compile(r"\bno (?:required )?checks reported\b")
READS = 60  # of the checks, at most
SECONDS = 10  # the pause between two reads


@dataclass(frozen=True)
class Check:
    """A required check as `gh pr checks` lists it; its link leads into the workflow run that reported it."""

    name: str
    bucket: str
    link: str


def referring(text: str) -> str:
    """The text with every closing keyword before an issue (`closes [#51]`, `Fixes #7`) turned into `refs`.

    release-please lists each commit's issues as `closes`, a `Refs #<n>` footer too, and GitHub closes every issue a
    merged pull request's text says it closes; an issue a release finishes was closed already by the push of its
    `Closes #<n>` commit (`closed_issues.py`), so a release closes none.
    """
    return CLOSING_WORD.sub(r"refs\1", text)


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


def required_checks(gh: Runner, number: str) -> list[Check] | Unparsed:
    """The required checks of the pull request's head commit, none when gh says so, or why they cannot be read.

    The JSON is read, the exit code of this call is not.
    """
    done = gh(["pr", "checks", number, "--required", "--json", "name,bucket,link"])
    if NONE_LISTED.search(done.stderr):
        return []
    rows = parse_json(done.stdout)
    if isinstance(rows, Unparsed) or not isinstance(rows, list):
        return Unparsed(done.stderr.strip() or "gh gave no list")
    return [
        Check(str(row.get("name")), str(row.get("bucket")), str(row.get("link")))
        for row in rows
        if isinstance(row, dict)
    ]


def unfinished(checks: list[Check], restarted: set[str]) -> list[str]:
    """What is still waited for: each check not green yet, and each restarted one whose new run is not listed yet."""
    running = {check.name for check in checks if check.bucket not in GREEN}
    missing = restarted - {check.name for check in checks}
    return sorted(running | missing) or ([] if checks else ["a required check to be listed"])


def held_by(read: Callable[[], list[Check] | Unparsed], wait: Callable[[float], None], old: dict[str, set[str]]) -> str:
    """Wait for the required checks to end; what holds the merge back, or an empty string once all are green.

    `old` names each check the edit restarted, with the links it had just before (empty when nothing was edited). It
    relies on one fact: an edit starts a new workflow run, and a run has an id of its own, so its check has another
    link. A restarted check under an old link counts for nothing, green or red; any other check counts as it is listed.
    When no run was listed before the edit, or the text needs no edit, the listed result is trusted, though it may be
    an older run's: GitHub's own refusal is what holds the merge then, while the new run is pending.
    """
    waiting = ""
    for done in range(READS):
        if done:
            wait(SECONDS)
        listed = read()
        if isinstance(listed, Unparsed):
            waiting = f"an answer about the checks ({listed.reason})"
            continue
        checks = [check for check in listed if check.link not in old.get(check.name, set())]
        red = [check.name for check in checks if check.bucket in RED]
        if red:
            return f"the required check {', '.join(red)} ended red"
        names = unfinished(checks, set(old))
        if not names:
            return ""
        waiting = ", ".join(names)
    return f"gave up after {READS} reads of the checks, {SECONDS} s apart, still waiting for {waiting}"


def edit(gh: Runner, number: str, body: str) -> dict[str, set[str]] | Unparsed:
    """Rewrite the pull request's text; the links each check this restarts had just before, or why it was not done."""
    before = required_checks(gh, number)
    if isinstance(before, Unparsed):
        return Unparsed(f"could not read the checks of #{number}: {before.reason}")
    edited = gh(["pr", "edit", number, "--body", body])
    if edited.returncode != 0:
        return Unparsed(f"gh could not edit #{number}: {edited.stderr.strip()}")
    return {name: {check.link for check in before if check.name == name} for name in RESTARTED}


def merge(gh: Runner, wait: Callable[[float], None], pull: dict[str, Json]) -> int:
    """Merge this release pull request once its text closes no issue and its required checks are green."""
    number, head = str(pull["number"]), str(pull["headRefOid"])
    body = referring(str(pull.get("body") or ""))
    old = edit(gh, number, body) if body != pull.get("body") else {}
    if isinstance(old, Unparsed):
        print(f"release: {old.reason}", file=sys.stderr)
        return 1
    held = held_by(lambda: required_checks(gh, number), wait, old)
    if held:
        print(f"release: not merging #{number}: {held}", file=sys.stderr)
        return 1
    merged = gh(["pr", "merge", number, "--squash", "--delete-branch", "--match-head-commit", head, "--body", body])
    if merged.returncode != 0:
        print(f"release: gh refused to merge #{number}: {merged.stderr.strip()}", file=sys.stderr)
        return 1
    print(f"Merged release pull request #{number}; the release workflow now tags, publishes and builds it.")
    return 0


def open_release(gh: Runner) -> dict[str, Json] | int:
    """The one release pull request, or the exit code once it is said why there is not exactly one."""
    listed = parse_json(gh(LIST).stdout)
    if isinstance(listed, Unparsed) or not isinstance(listed, list):
        print("release: could not read the open pull requests from gh", file=sys.stderr)
        return 1
    found = [pull for pull in listed if is_release(pull) and isinstance(pull, dict)]
    if not found:
        print("No release is waiting: release-please has no open release pull request.")
        return 0
    if len(found) > 1:
        print(f"release: {len(found)} release pull requests are open; merge the right one by hand", file=sys.stderr)
        return 1
    return found[0]


def release(gh: Runner, wait: Callable[[float], None]) -> int:
    """Merge the one release pull request, if one waits, measured first unless a green measure's numbers are on it;
    exit 1 when the list cannot be read or the merge is held."""
    pull = open_release(gh)
    if isinstance(pull, int):
        return pull
    run = measure(gh, wait, pull)
    if isinstance(run, Unparsed):
        print(f"release: not merging #{pull['number']}: {run.reason}", file=sys.stderr)
        return 1
    if run is None:
        return merge(gh, wait, pull)
    measured = open_release(gh)  # read again: the measure's commit moved the head, or the branch was made again
    if isinstance(measured, int):
        return measured
    held = refusal(measured, run)
    if held:
        print(f"release: not merging #{measured['number']}: {held}", file=sys.stderr)
        return 1
    return merge(gh, wait, measured)


def main() -> int:
    return release(lambda args: command(["gh", *args]), time.sleep)


if __name__ == "__main__":
    sys.exit(main())
