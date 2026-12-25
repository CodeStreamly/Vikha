# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the repository checks share: a throwaway git repository, and files written into a tree."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

LISTED = subprocess.run(["git", "rev-parse", "--local-env-vars"], capture_output=True, check=True, text=True)
# The GIT_* variables that name a repository, its files or its config, as git itself lists them.
LOCAL_TO_A_REPOSITORY = frozenset(LISTED.stdout.split())


def run_git(repo: Path, *args: str) -> str:
    """What git printed, run in `repo` whatever repository the caller's own git variables name."""
    done = subprocess.run(
        ["git", "-c", "user.name=Test", "-c", "user.email=test@example.invalid", *args],
        cwd=repo,
        capture_output=True,
        check=True,
        text=True,
        env={name: value for name, value in os.environ.items() if name not in LOCAL_TO_A_REPOSITORY},
    )
    return done.stdout.strip()


def write_file(root: Path, name: str, text: str) -> Path:
    """Write a file at a path under root, its folders made as needed."""
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


def new_repo(where: Path) -> Path:
    """A repository with one commit: a.txt, and a .gitignore that leaves out ignored/."""
    where.mkdir(parents=True, exist_ok=True)
    run_git(where, "init", "-q", "-b", "main")
    (where / "a.txt").write_text("one\n")
    (where / ".gitignore").write_text("ignored/\n")
    run_git(where, "add", "--all")
    run_git(where, "commit", "-q", "-m", "first")
    return where.resolve()
