# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The night push: every piece of unfinished work on this machine goes to GitHub, on branches `night/<date>/<name>`.

One command, by its exact form (`.claude/settings.json` → `sandbox.excludedCommands`), from the repository's root,
outside the sandbox (which cannot reach GitHub): `.venv/bin/python scripts/checks/night_push.py`, with no arguments.

A piece is a working copy whose files or commits GitHub does not hold (the main copy and every worktree git lists), a
stash, or a local branch. Files not committed go as a snapshot commit made beside the copy: its files, index, HEAD and
branches stay as they are, and a file git ignores never goes. When the day's branch of that name is there already, it
is added to, never rewritten.

What it may touch: it adds commits and refreshes `refs/remotes/origin/` in this repository, and on GitHub it only adds
to `refs/heads/night/<date>/`, one push a piece, never by force and never past git's pre-push hook. No quality run is
needed; what may not be public (`night_scan.py`, which the hook asks again) keeps its piece here, named with the reason,
and the rest still goes. In the end GitHub is asked what it holds, and a piece it does not show counts as not sent.

A worktree's folder and git folder are the sandboxed agent's to write, so they choose nothing here: git is told both
folders and takes its config from the main copy's `.git`, a copy whose `.git` file is not the one git made is not read
(git may have been told that some private folder is a copy), and no GIT_* variable of the caller reaches git.

Exit code: 0 when nothing stays on this machine only, 1 when something does, 2 when GitHub did not answer.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from collections.abc import Iterator
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from commit_gate import git, worktree_tree
from git_copies import CopyError
from night_scan import failure, is_ancestor, is_private_list_in_use, masked, unfit
from parsing import Unparsed
from repo import ROOT

HELD = "refs/remotes/origin"
SHOWN = 5  # findings named for one piece; the rest are counted
WAIT = 300  # seconds for one call to GitHub: a first push of a day's work may take minutes


@dataclass(frozen=True)
class Work:
    """A piece of work GitHub does not hold: its name, its commit, and the tree of its files when they differ."""

    name: str
    commit: str
    files: str | None = None


@dataclass(frozen=True)
class Outcome:
    """What became of a piece: where it is on GitHub, or why it is not there; `commit` is what was sent."""

    state: Literal["sent", "there", "kept"]
    name: str
    said: str
    commit: str = ""


@dataclass(frozen=True)
class Night:
    """One evening's push: the main copy and the day its branches carry."""

    root: Path
    day: str

    def branch(self, name: str) -> str:
        return f"night/{self.day}/{name}"

    def tip(self, name: str) -> str:
        """Today's branch of that name as the origin holds it; "" when there is none."""
        return git(self.root, "for-each-ref", "--format=%(objectname)", f"{HELD}/{self.branch(name)}")


def is_held(root: Path, commit: str) -> bool:
    """Whether a branch of the origin holds the commit."""
    return git(root, "for-each-ref", "--count=1", "--contains", commit, HELD) != ""


def safe(text: str, commit: str) -> str:
    """The text as the last part of a branch's name; the commit's first letters when nothing of it can stand there."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or commit[:7]


def listed(root: Path) -> list[tuple[Path, str]]:
    """Every working copy git lists, `root` (the main copy) first, with the commit it is on; its folder may be away."""
    blocks = git(root, "worktree", "list", "--porcelain").split("\n\n")
    copies = [dict(line.split(" ", 1) for line in block.splitlines() if " " in line) for block in blocks]
    return [(Path(fields["worktree"]), fields["HEAD"]) for fields in copies]


def changed_files(root: Path, place: Path, head: str) -> str | Unparsed:
    """The tree of a working copy's files when they differ from its commit, "" when they do not, or why it cannot be
    read."""
    try:
        files = worktree_tree(place, root)
        return "" if files == git(root, "rev-parse", f"{head}^{{tree}}") else files
    except (CopyError, OSError, subprocess.CalledProcessError) as error:
        return Unparsed(failure(error))


def name_of(root: Path, place: Path, head: str) -> str:
    """The name a working copy's branches carry."""
    return "main-copy" if place == root else safe(place.name, head)


def work_in(root: Path, place: Path, head: str) -> Work | Outcome | None:
    """What a working copy has that GitHub does not: None when nothing, an outcome when that is known already."""
    name = name_of(root, place, head)
    files = changed_files(root, place, head)
    if isinstance(files, Unparsed):
        return Outcome("kept", name, f"its files could not be read: {files.reason}")
    if not files:
        return None if is_held(root, head) else Work(name, head)
    shown = git(root, "for-each-ref", "--format=%(tree) %(refname:lstrip=3)", f"{HELD}/night")
    nights = dict(line.split(" ") for line in shown.splitlines())
    return Outcome("there", name, nights[files]) if files in nights else Work(name, head, files)


def pieces(root: Path) -> Iterator[Work | Outcome]:
    """Every piece of unfinished work, looked for one at a time: what an earlier one brought is not sent twice."""
    places = [(place, head) for place, head in listed(root) if place.is_dir()]
    for place, head in places:
        found = work_in(root, place, head)
        if found is not None:
            yield found
    for stash in git(root, "stash", "list", "--format=%H").split():
        if not is_held(root, stash):
            yield Work(f"stash-{stash[:7]}", stash)
    for line in git(root, "for-each-ref", "--format=%(objectname) %(refname:lstrip=2)", "refs/heads").splitlines():
        tip, branch = line.split(" ", 1)
        if tip not in {head for _, head in places} and not is_held(root, tip):
            yield Work(safe(branch, tip), tip)


def on_top(night: Night, work: Work) -> str:
    """The commit to send: the work's own when it can stand at the tip of today's branch as it is, else a snapshot on
    top of that tip and of the work's commit."""
    tip = night.tip(work.name)
    if work.files is None and (not tip or is_ancestor(night.root, tip, work.commit)):
        return work.commit
    parents = [tip] if tip else []
    if not tip or not is_ancestor(night.root, work.commit, tip):
        parents.append(work.commit)
    message = f"chore: unfinished work of {work.name}, kept for the night"
    files = work.files or f"{work.commit}^{{tree}}"
    return git(night.root, "commit-tree", files, *(f"-p{parent}" for parent in parents), "-m", message)


def called(root: Path, *args: str) -> tuple[bool, str]:
    """Whether git, asking GitHub, succeeded, and what it said (its output, else its error)."""
    try:
        done = subprocess.run(["git", *args], cwd=root, capture_output=True, check=False, timeout=WAIT)  # noqa: S603,S607
    except subprocess.TimeoutExpired as error:
        return False, f"GitHub did not answer within {error.timeout:.0f} s"
    if done.returncode == 0:
        return True, done.stdout.decode("utf-8", "replace").strip()
    return False, masked(done.stderr.decode("utf-8", "replace").strip())


def delivered(night: Night, work: Work) -> Outcome:
    """Send one piece to its branch of today, unless something in it may not be public."""
    try:
        commit = on_top(night, work)
        reasons = unfit(night.root, commit, night.tip(work.name))
    except subprocess.CalledProcessError as error:
        return Outcome("kept", work.name, f"git failed on it: {failure(error)}")
    if reasons:
        more = [f"and {len(reasons) - SHOWN} more"] if len(reasons) > SHOWN else []
        return Outcome("kept", work.name, "; ".join(reasons[:SHOWN] + more))
    done, said = called(night.root, "push", "origin", f"{commit}:refs/heads/{night.branch(work.name)}")
    if not done:
        return Outcome("kept", work.name, " ".join(said.split()) or "git refused the push and said nothing")
    return Outcome("sent", work.name, night.branch(work.name), commit)


def confirmed(night: Night, outcomes: list[Outcome]) -> list[Outcome]:
    """The outcomes, with every piece GitHub does not show at the commit sent, or was not read for, counted as kept."""
    done, said = called(night.root, "ls-remote", "origin", f"refs/heads/{night.branch('*')}")
    lines = said.splitlines() if done else []
    unread = f"pushed, but GitHub could not be read after it: {' '.join(said.split())}"
    return [
        replace(one, state="kept", said="GitHub does not show it after the push" if done else unread)
        if one.state == "sent" and f"{one.commit}\trefs/heads/{one.said}" not in lines
        else one
        for one in outcomes
    ]


def report(night: Night, outcomes: list[Outcome]) -> None:
    """The counts, a line a piece, and whether the private words were checked."""
    sent, there, kept = (sum(one.state == state for one in outcomes) for state in ("sent", "there", "kept"))
    print(f"Night push {night.day}: {sent} sent, {there} already on GitHub, {kept} kept on this machine only.")
    for one in outcomes:
        print(f"{one.state:<6} {one.said}" if one.state == "sent" else f"{one.state:<6} {one.name}: {one.said}")
    words = "checked" if is_private_list_in_use() else "not checked: VIKHA_PRIVATE_WORDS names no file"
    print(f"The private word list was {words}.")


def send(root: Path, day: str) -> int:
    """Send every piece of unfinished work to its branch of the day, and say what became of each."""
    done, said = called(root, "fetch", "--no-recurse-submodules", "--prune", "origin")
    if not done:
        print(f"night push: GitHub did not answer, nothing was sent: {' '.join(said.split())}", file=sys.stderr)
        return 2
    night = Night(root, day)
    outcomes: list[Outcome] = []
    for piece in pieces(root):
        if isinstance(piece, Outcome):
            outcomes.append(piece)
        elif piece.name in {one.name for one in outcomes}:
            outcomes.append(delivered(night, replace(piece, name=f"{piece.name}-{piece.commit[:7]}")))
        else:
            outcomes.append(delivered(night, piece))
    ended = confirmed(night, outcomes)
    report(night, ended)
    return 1 if any(one.state == "kept" for one in ended) else 0


def today() -> str:
    """The date on this machine's clock."""
    return datetime.now(UTC).astimezone().date().isoformat()


def without_callers_git() -> None:
    """Drop every GIT_* variable of the caller, so that none reaches git, and let git ask nobody anything."""
    for name in [name for name in os.environ if name.startswith("GIT_")]:
        del os.environ[name]
    os.environ["GIT_TERMINAL_PROMPT"] = "0"  # nobody is there to type a password: git fails instead of waiting


def main(argv: list[str]) -> int:
    if argv:
        print("usage: .venv/bin/python scripts/checks/night_push.py (no arguments)", file=sys.stderr)
        return 2
    without_callers_git()
    return send(ROOT, today())


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
