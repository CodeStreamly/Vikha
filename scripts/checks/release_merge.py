# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Release: merge release-please's open pull request, the one an agent merges, then clean up the night branches.

release-please keeps one release pull request open on the branch `release-please--branches--main`, labelled
`autorelease: pending`; merging it makes the `release` workflow tag the release, publish it and build its image
(`.github/workflows/release.yml`). This merges that pull request and no other (`release_pull.py`), a squash merge as
release-please advises, at the head commit that was read (`--match-head-commit`), so a commit pushed onto it meanwhile
stops the merge. Before that it rewrites the pull request's text when the text would close issues (`referring`), and
waits for the required checks: an edit starts them again, and GitHub refuses a merge while one runs. A red check, or one
not green at the last read, stops it. Before all of that, a branch that does not hold the numbers of a green measure of
this release is measured, and a measure that is not green stops the release (`release_measure.py`). First of all the
Node it is built on is compared with nodejs.org's list: a newer one of its line that mends security stops it
(`node_release.py`).

Then it waits for the `release` workflow's run on the merge commit (`release_workflow.py`) and, once that is green,
removes from GitHub the night branches the release made needless (`night_tidy.py`, which says what it may touch). With
no release waiting it reads the newest run on `main` instead, so the clean-up can be asked for at any later moment. A
run that is red, or not green at the last read, removes nothing and ends in an error. The same command finishes a
clean-up that failed, unless the next release is open by then; the release it followed stands.

Runs outside Claude Code's sandbox (`.claude/settings.json` → `sandbox.excludedCommands`), in this exact form, from the
repository's root:

    .venv/bin/python scripts/checks/release_merge.py
"""

from __future__ import annotations

import re
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass

import night_tidy
import node_release
from night_push import without_callers_git
from night_scan import masked
from parsing import Json, Unparsed, parse_json
from program_run import Runner, command
from release_measure import measured_release
from release_pull import Merged, other_open
from release_workflow import is_merged, not_green
from repo import ROOT
from workflow_runs import Pace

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
    for listed in Pace(READS, SECONDS, wait).each(read):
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


def is_merged_anyway(gh: Runner, number: str, said: str) -> bool:
    """Whether GitHub merged the release although gh's merge call failed, saying this; what became of it is printed.

    gh merges first and deletes the branch after, so the call can fail on a release that is merged: GitHub is asked,
    and gh's words decide nothing. A merge can also end just after a call that timed out, so one GitHub does not show
    yet is not called refused."""
    merged = is_merged(gh, number)
    if isinstance(merged, Unparsed):
        why = f"gh ended with an error: {said}; then {merged.reason}; run the same command again to finish it"
        told = f"it is not known whether #{number} was merged: {why}"
    elif merged:
        told = f"GitHub merged #{number}, though gh ended with an error: {said}"
    else:
        told = f"GitHub does not show #{number} as merged; gh said: {said}; run the same command again"
    print(f"release: {told}", file=sys.stderr)
    return merged is True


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
    if merged.returncode != 0 and not is_merged_anyway(gh, number, merged.stderr.strip()):
        return 1
    print(f"Merged release pull request #{number}; the release workflow now tags, publishes and builds it.", flush=True)
    return 0


def merged_release(gh: Runner, wait: Callable[[float], None]) -> Merged | None:
    """The release merged now, or by somebody else while it was measured, with no number when none waited; none once it
    is said why the release is not merged."""
    pull = measured_release(gh, wait)
    if isinstance(pull, Unparsed):
        print(f"release: {pull.reason}", file=sys.stderr)
        return None
    if isinstance(pull, dict):
        return Merged(str(pull["number"])) if merge(gh, wait, pull) == 0 else None
    if pull.number:
        newer = f" #{pull.newer} is open now." if pull.newer else ""
        print(f"Release pull request #{pull.number} was merged while it was measured.{newer}", flush=True)
    else:
        print("No release is waiting: release-please has no open release pull request.")
    return pull


def left_over(gh: Runner, number: str, once: str = "") -> str:
    """What to do about a clean-up that did not end well after the release `number` ("" when none waited), `once` saying
    from when on. The same command finishes it, unless another release is open by now: it would merge that one first,
    so then it is only said what may be left."""
    left = "some needless night branches may still be on GitHub"
    other = other_open(gh, number)
    if isinstance(other, Unparsed):
        only = "run the same command again only if no release is open: it would release that one first"
        step = f"{left}; {other.reason}; {only}"
    elif other:
        step = f"{left}, and this command would release #{other} before it removed them"
    else:
        step = f"run the same command again to finish the clean-up{once}"
    return f"release: {'the release stands; ' if number else ''}{step}."


def release(gh: Runner, wait: Callable[[float], None], tidy: Callable[[Runner], int]) -> int:
    """Merge the one release pull request, if one waits, then `tidy` once the release's workflow is green; exit 1 when
    the list cannot be read, the merge is held, the workflow does not end green, or `tidy` says so. A failure after the
    merge says that the release stands, and any failure of the clean-up what is left (`left_over`)."""
    done = merged_release(gh, wait)
    if done is None:
        return 1
    why = not_green(gh, wait, done.number)
    if why:
        print(f"release: no night branch was removed: {why}", file=sys.stderr)
        print(left_over(gh, done.number, ", once that workflow is green"), file=sys.stderr)
        return 1
    code = tidy(gh)
    if code != 0:
        print(left_over(gh, done.number), file=sys.stderr)
    return code


def asked(args: list[str]) -> subprocess.CompletedProcess[str]:
    """`gh`, run with these arguments; what it says of a failure carries no credential, so any of it may be printed."""
    done = command(["gh", *args])
    return subprocess.CompletedProcess(args, done.returncode, done.stdout, masked(done.stderr))


def main() -> int:
    without_callers_git()
    if node_release.holds_release(asked, node_release.index):
        return 1
    return release(asked, time.sleep, lambda gh: night_tidy.tidy(ROOT, gh))


if __name__ == "__main__":
    sys.exit(main())
