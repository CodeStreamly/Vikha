# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which folder is a copy of the repository, what git is told there, and two things git does that its docs leave out:
what it starts in another repository a copy holds."""

from __future__ import annotations

import subprocess
from pathlib import Path

import git_copies
import pytest
from git_copies import AnotherRepositoryError, Copy, CopyError
from gitrepo import new_repo, run_git, write_file
from programs import another_repository, git_folder_of, held_inside, main_and_worktree, with_a_program


def test_the_main_copy_and_a_worktree_are_told_their_own_folders_and_the_shared_one(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    common = main / ".git"
    assert git_copies.copy_of(main) == Copy(main, common, common)
    assert git_copies.copy_of(worktree, main) == Copy(worktree, common / "worktrees/wt", common)
    assert git_copies.copy_of(worktree) == Copy(worktree, common / "worktrees/wt", common)


def test_a_worktree_under_claude_s_folder_belongs_to_the_main_copy_above_it(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    place = main / ".claude/worktrees/one"
    run_git(main, "worktree", "add", "-q", "-b", "one", str(place))
    other, _ = another_repository(tmp_path)
    write_file(place, ".git", f"gitdir: {other}/.git/worktrees/one\n")
    assert git_copies.common_of(place) == main / ".git"
    with pytest.raises(CopyError, match=r"its \.git file is not the one git made"):
        git_copies.copy_of(place)


@pytest.mark.parametrize("pointer", [None, "", "gitdir: ../other/.git\n"])
def test_a_folder_git_made_no_copy_in_is_refused(tmp_path: Path, pointer: str | None) -> None:
    folder = tmp_path / "folder"
    folder.mkdir()
    if pointer is not None:
        write_file(folder, ".git", pointer)
    with pytest.raises(CopyError, match="git made no copy of a repository there"):
        git_copies.copy_of(folder)


def test_a_copy_of_another_repository_is_no_copy_of_this_one(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    other, _ = another_repository(tmp_path)
    for place in (worktree, main):
        with pytest.raises(CopyError, match=r"its \.git file is not the one git made"):
            git_copies.copy_of(place, other)


def test_git_gets_the_told_folders_and_no_git_variable_of_the_caller(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    main, worktree = main_and_worktree(tmp_path)
    monkeypatch.setenv("GIT_INDEX_FILE", str(tmp_path / "elsewhere"))
    monkeypatch.setenv("GIT_CONFIG_COUNT", "1")
    given = git_copies.copy_of(worktree, main).environment()
    assert {name: value for name, value in given.items() if name.startswith("GIT_")} == {
        "GIT_DIR": str(git_folder_of(main)),
        "GIT_COMMON_DIR": str(main / ".git"),
        "GIT_WORK_TREE": str(worktree),
    }
    assert "PATH" in given


def test_what_git_said_is_told_when_it_fails(tmp_path: Path) -> None:
    copy = git_copies.copy_of(new_repo(tmp_path / "main"))
    with pytest.raises(CopyError, match=r"^git rev-parse failed: fatal: Needed a single revision$"):
        copy.git("rev-parse", "--verify", "nowhere")


def test_a_folder_belongs_to_the_nearest_copy_above_it(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    (worktree / "a/b").mkdir(parents=True)
    inside = main / ".claude/worktrees/one"
    run_git(main, "worktree", "add", "-q", "-b", "one", str(inside))
    folders = [main, worktree / "a/b", inside, main / "missing", tmp_path]
    assert [git_copies.holder(folder, main) for folder in folders] == [main, worktree, inside, None, None]
    with pytest.raises(CopyError, match="it is in no copy of this repository"):
        git_copies.copy_holding(tmp_path, main)


def test_a_folder_that_names_a_shared_git_folder_is_judged_as_a_copy_and_refused(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    write_file(main, "to-main/.git", f"gitdir: {main}/.git\n")
    write_file(main, "to-worktree/.git", f"gitdir: {git_folder_of(main)}\n")
    (main / "linked").mkdir()
    (main / "linked/.git").symlink_to(main / ".git")
    names = ("to-main", "to-worktree", "linked")
    assert [git_copies.holder(main / name, worktree) for name in names] == [main / name for name in names]
    for name in names:
        with pytest.raises(CopyError, match=r"its \.git file is not the one git made"):
            git_copies.copy_holding(main / name, main)


def test_another_repository_nearer_than_the_copy_is_not_the_copy(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    inner = new_repo(main / "inner")
    run_git(main, "init", "-q", "--bare", "bare")
    write_file(main, "sent-on/.git", f"gitdir: {inner}/.git\n")
    assert [git_copies.holder(main / name, main) for name in ("inner", "bare", "sent-on")] == [None, None, None]


def test_a_git_folder_that_names_a_common_one_is_judged_as_part_of_the_copy_around_it(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    inner = new_repo(main / "inner")
    write_file(inner, ".git/commondir", f"{main}/.git\n")
    assert git_copies.holder(inner, main) == main


def test_the_index_that_holds_another_repository_is_refused_with_its_path(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    copy, index = git_copies.copy_of(main), main / ".git/index"
    git_copies.refuse_another_repository(copy, index)
    held_inside(main, tmp_path)
    with pytest.raises(AnotherRepositoryError) as refused:
        git_copies.refuse_another_repository(copy, index)
    assert refused.value.paths == "inner"


def test_the_command_runs_git_in_the_copy_and_ends_as_git_ends(
    tmp_path: Path, capfd: pytest.CaptureFixture[str]
) -> None:
    main, worktree = main_and_worktree(tmp_path)
    assert git_copies.main([str(worktree), "branch", "--show-current"]) == 0
    assert git_copies.main([str(main), "rev-parse", "--verify", "-q", "nowhere"]) == 1
    assert git_copies.main([str(main)]) == 2
    out, err = capfd.readouterr()
    assert (out, "git's arguments" in err) == ("side\n", True)
    other, ran = another_repository(tmp_path)
    write_file(worktree, ".git", f"gitdir: {other}/.git\n")
    assert (git_copies.main([str(worktree), "status"]), ran.exists()) == (2, False)
    said = f"{worktree} is not a copy git made: git made no copy of a repository there\n"
    assert capfd.readouterr() == ("", said)


def test_git_starts_nothing_in_another_repository_the_index_does_not_hold_yet(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    ran = with_a_program(new_repo(main / "inner"), tmp_path)
    run_git(main, "add", "--all")
    assert (run_git(main, "ls-files", "-s", "inner")[:6], ran.exists()) == ("160000", False)


ALONE = ("--ignore-submodules=all", "--no-recurse-submodules")


@pytest.mark.parametrize(
    "call",
    [
        ("status", "--porcelain", "--ignore-submodules=all"),
        ("diff", "--ignore-submodules=all", "HEAD"),
        ("fetch", "-q", "--no-recurse-submodules", "origin"),
        ("pull", "-q", "--ff-only", "--no-recurse-submodules", "origin", "main"),
    ],
)
def test_git_looks_into_another_repository_the_index_holds_unless_the_call_says_to_leave_it(
    tmp_path: Path, call: tuple[str, ...]
) -> None:
    new_repo(tmp_path / "origin")
    run_git(tmp_path, "clone", "-q", "origin", "copy")
    ran = held_inside(tmp_path / "copy", tmp_path)
    run_git(tmp_path / "copy", *call)
    left = ran.exists()
    subprocess.run(["git", *(word for word in call if word not in ALONE)], cwd=tmp_path / "copy", check=False)
    assert (left, ran.exists()) == (False, True)
