# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Whether a release of the product is breaking: a commit since the release before it is marked so.

A breaking release needs a person's step to upgrade (`.claude/rules/versioning.md`), so a team's copy never installs
it at night by itself: the release workflow tags the image of a plain release `<version>-night`, last, and a copy
installs at night only a release with that tag (`apps/gantt/server/src/domain/updates.ts`, `nightTarget`).

    python scripts/checks/release_kind.py vikha-v0.7.0    prints `breaking` or `plain`

The commits judged are those after the product's release tag before the one given, up to it; with no earlier tag,
every commit up to it. A commit is marked breaking by `!` before the colon or a `BREAKING CHANGE:` footer
(`commit_message.marked_breaking`). Standard library only: GitHub Actions runs it on the system's python3.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from commit_gate import git
from commit_message import marked_breaking

TAGS = "vikha-v[0-9]*"


def previous_release(tag: str, repo: Path) -> str | None:
    """The product's release tag before this one, or None when it is the first."""
    found = subprocess.run(  # noqa: S603
        ["git", "describe", "--tags", "--abbrev=0", "--match", TAGS, f"{tag}^"],  # noqa: S607
        cwd=repo,
        capture_output=True,
        text=True,
        check=False,
    )
    return found.stdout.strip() if found.returncode == 0 else None


def is_breaking(tag: str, repo: Path) -> bool:
    """Whether any commit of the release is marked breaking."""
    before = previous_release(tag, repo)
    span = tag if before is None else f"{before}..{tag}"
    shas = git(repo, "rev-list", "--no-merges", span).split()
    return any(marked_breaking(git(repo, "log", "-1", "--format=%B", sha)) for sha in shas)


def main(argv: list[str]) -> int:
    match argv:
        case [tag]:
            print("breaking" if is_breaking(tag, Path.cwd()) else "plain")
            return 0
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
