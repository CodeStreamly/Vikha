# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The version that first carried each issue, read from git: the first release tag (`vikha-v<version>`) whose
commits include the one whose footer closes it (`Closes #<n>`, `Fixes`, `Resolves`: `closed_issues.py`); for an
issue no commit closes (closed by hand, or by a commit from before the footers), the first release made after it was
closed.

A release carries everything on `main` up to its tag (`.claude/rules/versioning/`), so the tags, oldest first, cut
the history into what each release brought. A tag reaches the local repository with
`git fetch --no-recurse-submodules origin`.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from closed_issues import closed_by
from repo import git

TAG = "vikha-v"


@dataclass(frozen=True)
class Releases:
    """What the release tags say: each issue a release's commits close, and when each release was made, oldest first."""

    by_commit: dict[int, str]
    made: tuple[tuple[datetime, str], ...]

    def carrying(self, number: int, closed_at: str | None) -> str | None:
        """The first version that carried issue n, closed at `closed_at`; None while no release has."""
        if number in self.by_commit:
            return self.by_commit[number]
        if closed_at is None:
            return None
        closed = datetime.fromisoformat(closed_at)
        return next((version for when, version in self.made if when >= closed), None)


def releases(root: Path) -> Releases:
    """The release tags of the repository at `root`, read as `Releases`."""
    shape = "--format=%(refname:short) %(creatordate:iso-strict)"
    tags = git(root, "for-each-ref", "--sort=v:refname", shape, f"refs/tags/{TAG}*")
    made = tuple(
        (datetime.fromisoformat(when), tag.removeprefix(TAG))
        for tag, when in (line.split(" ", 1) for line in tags.splitlines())
    )
    return Releases(versions(root), made)


def versions(root: Path) -> dict[int, str]:
    """Each issue a release's commits close, with the first version that carried it."""
    found: dict[int, str] = {}
    previous = ""
    for tag in git(root, "tag", "--list", f"{TAG}*", "--sort=v:refname").split():
        span = f"{previous}..{tag}" if previous else tag
        for message in git(root, "log", "--format=%B%x00", span).split("\0"):
            for number in closed_by(message.strip()):
                found.setdefault(number, tag.removeprefix(TAG))
        previous = tag
    return found
