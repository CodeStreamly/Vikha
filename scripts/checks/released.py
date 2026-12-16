# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The version that first carried each issue, read from git: the first release tag (`vikha-v<version>`) whose
commits include the one whose footer closes it (`Closes #<n>`, `Fixes`, `Resolves`: `closed_issues.py`).

A release carries everything on `main` up to its tag (`.claude/rules/versioning.md`), so the tags, oldest first, cut
the history into what each release brought. A tag reaches the local repository with `git fetch origin`.
"""

from __future__ import annotations

from pathlib import Path

from closed_issues import closed_by
from repo import git

TAG = "vikha-v"


def versions(root: Path) -> dict[int, str]:
    """Each issue a release closed, with the first version that carried it."""
    found: dict[int, str] = {}
    previous = ""
    for tag in git(root, "tag", "--list", f"{TAG}*", "--sort=v:refname").split():
        span = f"{previous}..{tag}" if previous else tag
        for message in git(root, "log", "--format=%B%x00", span).split("\0"):
            for number in closed_by(message.strip()):
                found.setdefault(number, tag.removeprefix(TAG))
        previous = tag
    return found
