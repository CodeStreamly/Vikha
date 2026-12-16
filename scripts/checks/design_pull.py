# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Bring the designer's clone up to its origin, so a new design system version is taken from git (design.md).

The clone is `~/Projects/CodeStreamly/Vikha-Design`, or the folder `VIKHA_DESIGN_CLONE` names. It is fetched, every
branch with it (Design may publish a version before its branch is merged), then fast-forwarded; a clone whose origin
is not the design repository is not touched, and one with commits of its own is left for a person, never merged.
Claude Code keeps every `git -C` call in its sandbox, which cannot reach GitHub, so this script runs outside it by its
exact command (`.claude/settings.json` → `sandbox.excludedCommands`), from the repository's root:

    .venv/bin/python scripts/checks/design_pull.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from tasks_board import command

DEFAULT = "~/Projects/CodeStreamly/Vikha-Design"
REPOSITORY = "vikha-design"


def clone_path() -> Path:
    """Where the designer's clone is on this machine."""
    return Path(os.environ.get("VIKHA_DESIGN_CLONE", DEFAULT)).expanduser()


def git(clone: Path, *args: str) -> tuple[bool, str]:
    """Whether git succeeded in the clone, and what it said (its output, else its error)."""
    done = command(["git", "-C", str(clone), *args])
    return done.returncode == 0, (done.stdout if done.returncode == 0 else done.stderr).strip()


def is_design(url: str) -> bool:
    """Whether a remote's address is the design repository's, whatever host or form it is written in."""
    name = url.rstrip("/").removesuffix(".git").rsplit("/", 1)[-1].rsplit(":", 1)[-1]
    return name.lower() == REPOSITORY


def pull(clone: Path) -> int:
    """Fetch the clone's origin and fast-forward it; exit 1, saying why, when it cannot be done."""
    found, url = git(clone, "remote", "get-url", "origin")
    if not clone.is_dir() or not found:
        print(f"design pull: no clone of the design repository at {clone}", file=sys.stderr)
        return 1
    if not is_design(url):
        print(f"design pull: the origin of {clone} ({url}) is not the design repository", file=sys.stderr)
        return 1
    steps: list[list[str]] = [["fetch", "--prune", "origin"], ["pull", "--ff-only"]]
    for step in steps:
        done, said = git(clone, *step)
        if not done:
            print(f"design pull: git {step[0]} {step[-1]} failed: {said}", file=sys.stderr)
            return 1
    _, head = git(clone, "rev-parse", "HEAD")
    print(f"Design clone {clone} at {head[:12]}, with every branch of its origin fetched.")
    return 0


def main() -> int:
    return pull(clone_path())


if __name__ == "__main__":
    sys.exit(main())
