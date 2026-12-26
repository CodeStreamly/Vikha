# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The clean-up of the night branches: those a release made needless go from GitHub, the rest stay with their reason.

The last step of the release command (`release_merge.py`), so it runs outside the sandbox as a part of it.

A branch `night/<date>/<name>` (`night_push.py` makes them) is removed when no open pull request is made from it and a
later branch of the same piece of work is on GitHub (the name after the day is the piece's), or both hold:

- nothing on this machine still rests on it: the working copy it was sent from has no file not committed, a new one
  too, among the files it changed (the same file being edited in another copy is other work), and no history of a
  working copy, a stash or a local branch holds one of its commits that `origin/main` lacks. A copy whose files cannot
  be read may rest on any branch, so it keeps them all; one whose folder is away has no files to ask for and holds by
  its commit alone;
- `origin/main` has taken every file the branch changed (`night_taken.py` says what that means).

What it may touch: `gh` only lists the open pull requests; on GitHub it only deletes branches of exactly that name,
through git's pre-push hook, each only while it is at the commit judged (`--force-with-lease`: a condition on the
delete, nothing is forced); in this repository it refreshes `refs/remotes/origin/` and adds
`refs/keep/night/<date>/<name>` at each tip before its delete, so the commit printed brings it back. In the
end GitHub is asked what it holds, and a branch it still shows counts as not removed.
"""

from __future__ import annotations

import subprocess
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from commit_gate import git
from night_push import HELD, called, changed_files, listed, name_of
from night_scan import NIGHT, PUBLIC, failure, masked
from night_taken import DROPPED, Branch, Taken, changes, paths
from parsing import Unparsed, parse_json
from tasks_board import Runner

KEEP = "refs/keep"
MOVED = "it moved on GitHub meanwhile"
MOST = 1000  # open pull requests asked for: gh lists 30 when it is not told how many
PULLS = ["pr", "list", "--state", "open", "--limit", str(MOST), "--json", "number,headRefName"]


@dataclass(frozen=True)
class Fate:
    """What became of a branch: removed when no reason is given, else why it stays; `is_failed` when it should have
    gone and did not."""

    branch: Branch
    reason: str = ""
    is_failed: bool = False


@dataclass(frozen=True)
class Here:
    """What lies here: the files not committed of each working copy, by the name its branches carry, who holds each
    commit main lacks, what is unreadable."""

    files: dict[str, tuple[str, set[str]]] = field(default_factory=dict)
    commits: defaultdict[str, list[str]] = field(default_factory=lambda: defaultdict(list))
    unread: list[str] = field(default_factory=list)

    def resting(self, piece: str, commits: list[str], changed: set[str]) -> list[str]:
        """Who rests on a branch of this piece of work, these commits and changed files, each named once."""
        copy, files = self.files.get(piece, ("", set[str]()))
        editing = [copy] if files & changed else []
        holding = [who for commit in commits for who in self.commits.get(commit, [])]
        return sorted({*self.unread, *editing, *holding})


def on_this_machine(root: Path, main: str) -> Here:
    """Every working copy, stash and local branch, with the files and the commits `main` lacks that it holds."""
    here = Here()
    tips: list[tuple[str, str]] = []
    for place, head in listed(root):
        copy = f"the working copy {place.name}"
        if not place.is_dir():
            tips += [(head, f"{copy}, whose folder is away")] if head.strip("0") else []
            continue
        files = changed_files(root, place, head)
        if isinstance(files, Unparsed):
            here.unread.append(f"{copy}, whose files could not be read ({files.reason})")
            continue
        tips.append((head, copy))
        if files:
            here.files[name_of(root, place, head)] = (copy, paths(root, "diff-tree", "-r", head, files))
    tips += [(stash, f"the stash {stash[:7]}") for stash in git(root, "stash", "list", "--format=%H").split()]
    rows = git(root, "for-each-ref", "--format=%(objectname) %(refname:lstrip=2)", "refs/heads").splitlines()
    tips += [(tip, f"the local branch {name}") for tip, name in (row.split(" ", 1) for row in rows)]
    for tip, who in tips:
        for commit in fresh(root, tip, main):
            here.commits[commit].append(who)
    return here


def night_branches(root: Path) -> list[Branch]:
    """The origin's branches whose whole name is one the evening push gives, as the last fetch brought them, in the
    order of their names, so of their days."""
    rows = git(root, "for-each-ref", "--format=%(objectname) %(refname:lstrip=3)", f"{HELD}/night")
    found = [Branch(name, commit) for commit, name in (row.split(" ", 1) for row in rows.splitlines())]
    return [branch for branch in found if NIGHT.fullmatch(branch.ref)]


def fresh(root: Path, tip: str, main: str) -> list[str]:
    """The commits in the history of `tip` that `main` lacks."""
    return git(root, "rev-list", tip, "--not", main).split()


def open_pulls(gh: Runner) -> dict[str, int] | Unparsed:
    """The number of the open pull request made from each branch, or why they are not all known."""
    done = gh(PULLS)
    rows = parse_json(done.stdout) if done.returncode == 0 else None
    if not isinstance(rows, list):
        return Unparsed(" ".join(done.stderr.split()) or "gh gave no list")
    if len(rows) >= MOST:
        return Unparsed(f"gh listed {MOST} of them, the most it was asked for, so there may be more")
    found: dict[str, int] = {}
    for row in rows:
        name, number = (row.get("headRefName"), row.get("number")) if isinstance(row, dict) else (None, None)
        if not isinstance(name, str) or not isinstance(number, int):
            return Unparsed("gh listed one without its number or branch")
        found[name] = number
    return found


@dataclass(frozen=True)
class Judge:
    """What the branches are judged by: the open pull requests, what lies on this machine, what main has taken and the
    last branch of each piece of work."""

    pulls: dict[str, int]
    here: Here
    taken: Taken
    last: dict[str, Branch]

    def reason(self, branch: Branch) -> str:
        """Why the branch stays; "" when it may go."""
        if branch.name in self.pulls:
            return f"the pull request #{self.pulls[branch.name]} made from it is open"
        if self.last[branch.piece] != branch:
            return ""
        root, main = self.taken.root, self.taken.main
        work = changes(root, branch.commit, main)
        resting = self.here.resting(branch.piece, list(work.commits), work.files)
        if resting:
            return f"still rests here: {', '.join(resting)}"
        return self.taken.missing(work) if work.base else "it has no history in common with main"


def keep(root: Path, branch: Branch) -> None:
    """Keep the branch's commit in this repository, and beside it one kept earlier under the same name."""
    ref = f"{KEEP}/{branch.name}"
    before = git(root, "for-each-ref", "--format=%(objectname)", ref)
    if before not in ("", branch.commit):
        git(root, "update-ref", f"{ref}-{before[:7]}", before)
    git(root, "update-ref", ref, branch.commit)


def on_github(root: Path) -> dict[str, str] | Unparsed:
    """The commit of each branch under `night/` as GitHub shows it now, or why it did not answer."""
    done, said = called(root, "ls-remote", "origin", "refs/heads/night/*")
    if not done:
        return Unparsed(" ".join(said.split()))
    return {ref: commit for commit, ref in (line.split("\t", 1) for line in said.splitlines())}


def words_on(branch: Branch, said: str) -> str:
    """What git said of this branch's delete: the lines that name it and those GitHub sent, else all it said."""
    lines = [" ".join(line.split()) for line in masked(said).splitlines() if line.strip()]
    own = [line for line in lines if branch.name in line.split() or line.startswith("remote: ")]
    return " ".join(own or lines) or "git said nothing"


def ended(branch: Branch, said: str, after: dict[str, str] | Unparsed) -> Fate:
    """What became of a branch whose delete was asked for, by what GitHub shows afterwards."""
    if isinstance(after, Unparsed):
        return Fate(branch, f"asked to go at {branch.commit}, not confirmed: {after.reason}", is_failed=True)
    if after.get(branch.ref, branch.commit) != branch.commit:
        return Fate(branch, MOVED)
    why = f"still on GitHub after its delete: {words_on(branch, said)}" if branch.ref in after else ""
    return Fate(branch, why, is_failed=bool(why))


def removed(root: Path, branches: list[Branch]) -> list[Fate]:
    """Delete the branches still at the commit judged, in one push, and say what GitHub shows of each afterwards."""
    before = on_github(root)
    if isinstance(before, Unparsed):
        return [Fate(branch, f"not asked to go: {before.reason}", is_failed=True) for branch in branches]
    moved = [branch for branch in branches if before.get(branch.ref, branch.commit) != branch.commit]
    asked = [branch for branch in branches if before.get(branch.ref) == branch.commit]
    judged = [f"--force-with-lease={branch.ref}:{branch.commit}" for branch in asked]
    said = called(root, "push", "origin", *judged, "--delete", *(branch.ref for branch in asked))[1] if asked else ""
    after = on_github(root)
    left = [ended(branch, said, after) for branch in branches if branch not in moved]
    return [Fate(branch, MOVED) for branch in moved] + left


def line_on(fate: Fate) -> str:
    """The report's line of one branch: the command that brings it back, or why it stays."""
    name, commit = fate.branch.name, fate.branch.commit
    if fate.reason:
        return f"stays   {name}: {fate.reason}"
    return f"removed {name} at {commit}; to bring it back: git push origin {commit}:{fate.branch.ref}"


def report(fates: list[Fate]) -> None:
    """The counts, then a line a branch."""
    if not fates:
        print("Night branches: none on GitHub, nothing to remove.")
        return
    staying = sum(1 for fate in fates if fate.reason)
    print(f"Night branches: {len(fates) - staying} removed, {staying} {'stays' if staying == 1 else 'stay'}.")
    lines = {fate.branch.name: line_on(fate) for fate in fates}
    for name in sorted(lines):
        print(lines[name])


def tidy(root: Path, gh: Runner) -> int:
    """Remove the needless night branches from GitHub and say what became of each; exit 1 when GitHub did not answer,
    git or gh failed, or a branch that should have gone is still there."""
    done, said = called(root, "fetch", "--no-recurse-submodules", "--prune", "origin")
    if not done:
        print(f"night branches: GitHub did not answer, nothing was removed: {' '.join(said.split())}", file=sys.stderr)
        return 1
    try:
        branches = night_branches(root)
        pulls = open_pulls(gh) if branches else {}
        if isinstance(pulls, Unparsed):
            why = f"the open pull requests are not known, nothing was removed: {pulls.reason}"
            print(f"night branches: {why}", file=sys.stderr)
            return 1
        main = git(root, "rev-parse", PUBLIC)
        last = {branch.piece: branch for branch in branches}
        judge = Judge(pulls, on_this_machine(root, main), Taken(root, main), last)
        fates = [Fate(branch, judge.reason(branch)) for branch in branches]
        needless = [fate.branch for fate in fates if not fate.reason]
        for branch in needless:
            keep(root, branch)
    except subprocess.CalledProcessError as error:
        print(f"night branches: git failed, nothing was removed: {failure(error)}", file=sys.stderr)
        return 1
    outcomes = [fate for fate in fates if fate.reason] + (removed(root, needless) if needless else [])
    for fate in outcomes:
        if not fate.reason:
            git(root, "update-ref", "-d", f"{DROPPED}/{fate.branch.name}")
    report(outcomes)
    return 1 if any(fate.is_failed for fate in outcomes) else 0
