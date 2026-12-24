# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of git calls share: a repository whose own config names a program, which leaves a file when git
starts it, so a test sees that a call did not."""

from __future__ import annotations

from pathlib import Path

from gitrepo import new_repo, run_git, write_file

ASKS_TO_BE_FETCHED = (
    '[submodule "inner"]\n\tpath = inner\n\turl = ./inner\n\tfetchRecurseSubmodules = true\n\tignore = none\n'
)


def with_a_program(repository: Path, tmp_path: Path) -> Path:
    """The repository's config names a program for git to start when it looks for changes, reads a changed file or
    sends to a fetch; the file that program leaves."""
    ran = tmp_path / "ran"
    tool = write_file(tmp_path, "tool.sh", f"#!/bin/sh\ntouch '{ran}'\n")
    tool.chmod(0o755)
    run_git(repository, "config", "remote.origin.url", str(repository))
    run_git(repository, "config", "remote.origin.uploadpack", str(tool))
    run_git(repository, "config", "filter.tool.clean", str(tool))
    run_git(repository, "config", "core.fsmonitor", str(tool))
    write_file(repository, ".git/info/attributes", "* filter=tool\n")
    write_file(repository, "a.txt", "two\n")  # as long as it was, so git has to read it
    return ran


def another_repository(tmp_path: Path) -> tuple[Path, Path]:
    """A repository beside the copies whose config names a program, and the file that program leaves."""
    other = new_repo(tmp_path / "other")
    return other, with_a_program(other, tmp_path)


def held_inside(copy: Path, tmp_path: Path) -> Path:
    """Another repository at `inner`, held by the copy's index and asking to be looked into and fetched with it; the
    file its program leaves."""
    inner = new_repo(copy / "inner")
    run_git(copy, "add", "inner")
    write_file(copy, ".gitmodules", ASKS_TO_BE_FETCHED)
    return with_a_program(inner, tmp_path)


def main_and_worktree(tmp_path: Path) -> tuple[Path, Path]:
    """A repository and one worktree of it, on the branch `side`."""
    main = new_repo(tmp_path / "main")
    run_git(main, "worktree", "add", "-q", "-b", "side", str(tmp_path / "wt"))
    return main, (tmp_path / "wt").resolve()


def git_folder_of(main: Path) -> Path:
    """The git folder of that worktree."""
    return main / ".git/worktrees/wt"
