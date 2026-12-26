# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a night branch changed, and which of it `origin/main` has not taken (`night_tidy.py` asks it, and says what it
may touch; this only reads the repository).

What a branch changed is its tip against the commit where it left `main`, and each of its commits that `main` lacks
against its parents: a stash keeps its new files in a commit of their own, and a later push of the day may have dropped
what an earlier one brought. A merge changed only the files that differ from all its parents: one equal to a parent is
main's own, or the work of a commit that is listed itself.

`main` has taken a file when either holds:

- the tip differs in the file from where the branch left `main`, and `main` has it as the tip does, content and mode,
  or neither has it. A file that only an earlier commit of the branch changed is the branch's work too, whether the tip
  dropped it or has it back in main's form, so this says nothing of it: an edit dropped on purpose keeps its branch;
- a commit of `main` that is no release's own changed the file since each commit that brought it left `main`: work lands
  with the main session's fixes, so often in another form. A release's own commit is one that changes the manifest of
  the versions, which only a release writes (`.claude/rules/versioning/who-changes-a-version.md`): it moves the version
  in files whose work it did not take.

Work thrown away on purpose is never taken, so whoever throws it away marks its branch here, at its commit:
`git update-ref refs/dropped/night/<date>/<name> <commit>`. Nothing of a commit so marked is asked of `main`; a branch
that went on since is another commit, so it is asked again. `night_tidy.py` takes the mark away with the branch.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

from commit_gate import git
from night_push import SHOWN
from night_scan import agrees, answer

MANIFEST = ".release-please-manifest.json"
DROPPED = "refs/dropped"
COMMIT = "//"  # before a commit's hash in what git lists: no path in a repository begins with it


@dataclass(frozen=True)
class Branch:
    """A night branch as the origin held it when it was judged: its name and its commit."""

    name: str
    commit: str

    @property
    def ref(self) -> str:
        return f"refs/heads/{self.name}"

    @property
    def piece(self) -> str:
        """The piece of work it was made from, as the evening push names it: the name after the day."""
        return self.name.rsplit("/", 1)[1]


@dataclass(frozen=True)
class Since:
    """The files main changed since some commit: by its ordinary commits, and by a release's own."""

    ordinary: set[str] = field(default_factory=set)
    released: set[str] = field(default_factory=set)


@dataclass(frozen=True)
class Changes:
    """What a branch changed: the files of its tip against `base`, where it left main ("" when it never was on it), and
    the files of each of its commits main lacks."""

    tip: str
    base: str
    whole: set[str]
    commits: dict[str, set[str]]

    @property
    def files(self) -> set[str]:
        return self.whole.union(*self.commits.values())


def paths(root: Path, *args: str) -> set[str]:
    """The files in which two trees differ, as this call of git names them; a renamed file is its two names."""
    named = answer(root, *args[:1], "--no-renames", "--name-only", "-z", *args[1:])
    return {name for name in named.split("\0") if name}


def by_commit(root: Path, *which: str) -> dict[str, set[str]]:
    """The files each of these commits changed, by its hash; one with no parent has all its files."""
    found: dict[str, set[str]] = {}
    shown = ("--no-renames", "--name-only", "-z", f"--format={COMMIT}%H", "--diff-merges=combined")
    for block in f"\0{answer(root, '-c', 'log.showRoot=true', 'log', *shown, *which)}".split(f"\0{COMMIT}")[1:]:
        commit, _, names = block.partition("\0")
        found[commit] = {name for name in names.removeprefix("\n").split("\0") if name}
    return found


def left_at(root: Path, commit: str, main: str) -> str:
    """The commit where this one left main; "" when they have no history in common."""
    ends = ("merge-base", commit, main)
    return git(root, *ends) if agrees(root, *ends) else ""


def changes(root: Path, tip: str, main: str) -> Changes:
    """What the branch whose tip this is changed."""
    base = left_at(root, tip, main)
    whole = paths(root, "diff-tree", "-r", base, tip) if base else set()
    return Changes(tip, base, whole, by_commit(root, tip, "--not", main))


def named(files: set[str], why: str) -> list[str]:
    """The first of these files and the number of the rest, with why they are not taken; nothing for no file."""
    shown = sorted(files)
    more = f" and {len(shown) - SHOWN} more" if len(shown) > SHOWN else ""
    return [f"{', '.join(shown[:SHOWN])}{more} ({why})"] if files else []


@dataclass(frozen=True)
class Taken:
    """What `main`, at this commit, has taken; what it changed since a commit is asked of git once."""

    root: Path
    main: str
    known: dict[str, Since] = field(default_factory=dict)

    def since(self, base: str) -> Since:
        """What main changed since `base`."""
        if base not in self.known:
            made = by_commit(self.root, f"{base}..{self.main}").values()
            ordinary = {name for files in made if MANIFEST not in files for name in files}
            released = {name for files in made if MANIFEST in files for name in files}
            self.known[base] = Since(ordinary, released)
        return self.known[base]

    def unlike(self, work: Changes) -> set[str]:
        """The files the tip changed that main does not have as it does, and those only an earlier commit changed."""
        earlier = work.files - work.whole
        return (work.whole & paths(self.root, "diff-tree", "-r", work.tip, self.main)) | earlier

    def missing(self, work: Changes) -> str:
        """The files of the branch main has not taken, with what did not hold of them; "" when it took them all, or when
        the branch was given up."""
        if git(self.root, "for-each-ref", "--points-at", work.tip, DROPPED):
            return ""
        unlike = self.unlike(work)
        brought = [(work.base, work.whole & unlike)]
        for commit, files in work.commits.items():
            if files & unlike:
                brought.append((left_at(self.root, commit, self.main) or work.base, files & unlike))
        untouched: set[str] = set()
        released: set[str] = set()
        for base, files in brought:
            since = self.since(base)
            released |= (files & since.released) - since.ordinary
            untouched |= files - since.ordinary - since.released
        told = [
            *named(untouched - released, "not there as the branch made it, not changed there since"),
            *named(released, "not there as the branch made it, changed there since only by a release"),
        ]
        return f"main has not taken {'; '.join(told)}" if told else ""
