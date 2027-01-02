# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the repository checks share: a throwaway git repository, and files written into a tree."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from repo import ROOT

LISTED = subprocess.run(["git", "rev-parse", "--local-env-vars"], capture_output=True, check=True, text=True)
# The GIT_* variables that name a repository, its files or its config, as git itself lists them.
LOCAL_TO_A_REPOSITORY = frozenset(LISTED.stdout.split())


def own_git_first(path: str) -> str:
    """This PATH with git's own folder before the others, where git names one that holds it.

    `/usr/bin/git` of a Mac is Apple's launcher: on each call it looks for git again, which takes a third of a second
    once HOME is another folder, as in many tests. The git it then starts is this one. Elsewhere git names its folder
    too; where it names none with a git in it, git is found as before.
    """
    asked = subprocess.run(
        ["git", "--exec-path"], capture_output=True, check=False, text=True, env={**os.environ, "PATH": path}
    )
    folder = asked.stdout.strip()
    is_first = path.split(os.pathsep, maxsplit=1)[0] == folder
    return path if is_first or shutil.which("git", path=folder) is None else f"{folder}{os.pathsep}{path}"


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


def left_out(_folder: str, names: list[str]) -> list[str]:
    """What of the scripts the repository below does without."""
    return [name for name in names if name in {"tests", "__pycache__"}]


def repo_with_our_scripts(where: Path) -> Path:
    """A repository that holds the scripts of this one, without their tests, and runs them on its Python."""
    made = new_repo(where)
    shutil.copytree(ROOT / "scripts", made / "scripts", ignore=left_out)
    (made / ".venv").symlink_to(ROOT / ".venv")
    return made
