# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A worker's work the main session changed on the way in is landed once the commits that brought it are named, and
only those: each a plain commit in origin/main made after the worktree left it."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

import pytest
import worktree_done
from gitrepo import run_git, write_file
from worktrees import NAME, land, make_copies, removed


@pytest.fixture(name="copies")
def copies(tmp_path: Path) -> tuple[Path, Path]:
    return make_copies(tmp_path)


def test_work_fixed_on_the_way_in_is_removed_when_its_commit_is_named(copies: tuple[Path, Path]) -> None:
    root, place = copies
    write_file(place, "plan.md", "the agent's plan\n")
    brought = land(root, {"plan.md": "the agent's plan, fixed by the gate\n"})
    land(root, {"plan.md": "changed again by the next task\n"})
    assert removed(root, place, brought) == (0, False, "")


def test_work_brought_in_by_several_commits_is_removed_when_each_is_named(copies: tuple[Path, Path]) -> None:
    root, place = copies
    write_file(place, "a.txt", "the agent's\n")
    write_file(place, "b.txt", "the agent's too\n")
    first = land(root, {"a.txt": "the agent's, fixed\n"})
    second = land(root, {"b.txt": "the agent's too, fixed\n"})
    assert removed(root, place, first, second) == (0, False, "")


def test_a_file_the_named_commit_brought_in_under_another_name_is_landed(copies: tuple[Path, Path]) -> None:
    root, place = copies
    write_file(place, "migrations/20261217155248_clients.sql", "create table clients ();\n")
    brought = land(root, {"migrations/20261217150321_clients.sql": "create table clients ();\n"})
    land(root, {"migrations/20261217150321_clients.sql": None})
    assert removed(root, place, brought) == (0, False, "")


def brought_one_of_two(root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    write_file(place, "b.txt", "never brought in\n")
    return land(root, {"a.txt": "the agent's, fixed\n"}), "not in origin/main yet: b.txt"


def committed_not_pushed(root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    write_file(root, "a.txt", "the agent's, fixed\n")
    run_git(root, "commit", "-q", "-am", "committed, not pushed")
    unpushed = run_git(root, "rev-parse", "HEAD").strip()
    return unpushed, f"{unpushed} is not in origin/main"


def no_commit(_root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    return "no-such-commit", "no-such-commit is not a commit"


def older_than_the_worktree(root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    first = run_git(root, "rev-list", "--max-parents=0", "HEAD").strip()
    return first, f"{first} is older than the worktree"


def a_merge(root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    run_git(root, "checkout", "-q", "-b", "side")
    write_file(root, "a.txt", "from the side\n")
    run_git(root, "commit", "-q", "-am", "side")
    run_git(root, "checkout", "-q", "main")
    write_file(root, "b.txt", "on main\n")
    run_git(root, "add", "--all")
    run_git(root, "commit", "-q", "-m", "main")
    run_git(root, "merge", "-q", "--no-edit", "side")
    run_git(root, "push", "-q", "origin", "main")
    merge = run_git(root, "rev-parse", "HEAD").strip()
    return merge, f"{merge} is a merge"


@pytest.mark.parametrize(
    "setup",
    [brought_one_of_two, committed_not_pushed, no_commit, older_than_the_worktree, a_merge],
    ids=["only the files it changed", "not in origin/main", "no commit", "older than the worktree", "a merge"],
)
def test_a_named_commit_vouches_only_for_what_it_pushed(
    copies: tuple[Path, Path],
    setup: Callable[[Path, Path], tuple[str, str]],
    capsys: pytest.CaptureFixture[str],
) -> None:
    root, place = copies
    landed, said = setup(root, place)
    assert worktree_done.remove(root, NAME, landed) == 1
    assert (place / ".git").is_file()
    assert capsys.readouterr().err == f"worktree done: {said}; kept\n"


def test_the_command_takes_the_commits_that_brought_the_work(
    copies: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    root, place = copies
    write_file(place, "a.txt", "the agent's\n")
    brought = land(root, {"a.txt": "the agent's, fixed\n"})
    monkeypatch.setattr(worktree_done, "ROOT", root)
    monkeypatch.setattr("sys.argv", ["worktree_done.py", NAME, brought])
    assert worktree_done.main() == 0
    assert not place.exists()
