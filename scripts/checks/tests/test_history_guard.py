# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The history guard: no force push, no rewritten history, no lost uncommitted work."""

from __future__ import annotations

import io
import json
from pathlib import Path

import calls
import history_guard as guard
import pytest
from gitrepo import new_repo, write_file
from hookcalls import call, reason_of
from parsing import Json
from programs import another_repository, held_inside, main_and_worktree


def bash(command: str, cwd: Path) -> dict[str, Json]:
    event = call("Bash", command=command)
    event["cwd"] = str(cwd)
    return event


@pytest.mark.parametrize(
    ("command", "says"),
    [
        ("git push --force origin main", "never force-push"),
        ("git push -f", "never force-push"),
        ("git push -uf origin main", "never force-push"),
        ("git push --force-with-lease=main origin main", "never force-push"),
        ("git push origin +main", "never force-push"),
        ("git -C . push --mirror", "never force-push"),
        ("git commit --amend --no-edit", "`git commit` rewrites history"),
        ("ls && git rebase -i HEAD~3", "`git rebase` rewrites history"),
        ("git rebase --continue", "`git rebase` rewrites history"),
        ("git filter-repo --path secrets", "`git filter-repo` rewrites history"),
        ("git reset --hard HEAD~1", "`git reset` rewrites history"),
        ("git reflog expire --expire=now --all", "`git reflog` rewrites history"),
        ("git reflog delete HEAD@{1}", "`git reflog` rewrites history"),
        ("git clean -fd", "`git clean` deletes files git does not track"),
        ("git clean -d -f", "`git clean` deletes files git does not track"),
        ("git clean -fd --exclude=bin", "`git clean` deletes files git does not track"),
        ("git -c clean.requireForce=false clean -d", "`git clean` deletes files git does not track"),
        ("git stash drop", "`git stash` would throw stashed work away"),
        ("git stash clear", "`git stash` would throw stashed work away"),
        ("git branch -D topic", "`git branch` by force drops commits"),
        ("git branch --delete --force topic", "`git branch` by force drops commits"),
        ("git branch -rd -f origin/topic", "`git branch` by force drops commits"),
        ("git branch -f main HEAD~3", "`git branch` by force drops commits"),
    ],
)
def test_a_rewrite_or_a_wipe_is_refused(tmp_path: Path, command: str, says: str) -> None:
    reason = guard.decide(bash(command, tmp_path))
    assert reason is not None
    assert says in reason


def test_a_file_with_changes_is_never_checked_out_over(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "a.txt").write_text("changed\n")
    for command in (
        "git checkout -- a.txt",
        "git checkout HEAD -- .",
        "git restore a.txt",
        "git restore -s HEAD~1 a.txt",
        "git restore --worktree a.txt",
    ):
        reason = guard.decide(bash(command, repo), repo)
        assert reason is not None
        assert "would overwrite uncommitted changes in" in reason
    assert guard.decide(bash("cd missing && git restore a.txt", repo), repo) is not None


UNTOLD = (
    "`git restore` may overwrite uncommitted changes in a.txt (git is not asked in {folder}: {why}); copy the file "
    "first and write the copy back (.claude/rules/tests/)"
)
NO_COPY = "it is in no copy of this repository"


def test_a_folder_that_does_not_exist_counts_as_holding_changes(tmp_path: Path) -> None:
    repo, missing = new_repo(tmp_path / "repo"), tmp_path / "missing"
    assert guard.decide(bash("git restore a.txt", missing), repo) == UNTOLD.format(folder=missing, why=NO_COPY)


def test_git_is_not_asked_in_another_repository_so_a_file_there_counts_as_changed(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    other, ran = another_repository(tmp_path)
    assert (guard.decide(bash("git restore a.txt", other), repo), ran.exists()) == (
        UNTOLD.format(folder=other, why=NO_COPY),
        False,
    )


def test_a_worktree_whose_git_file_names_another_git_folder_is_not_asked(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    other, ran = another_repository(tmp_path)
    write_file(worktree, ".git", f"gitdir: {other}/.git\n")
    said = guard.decide(bash("git restore a.txt", worktree), main)
    assert (said, ran.exists()) == (UNTOLD.format(folder=worktree, why="its .git file is not the one git made"), False)


def test_a_clean_file_is_restored_without_looking_into_another_repository_the_copy_holds(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    ran = held_inside(repo, tmp_path)
    (repo / "folder").mkdir()
    assert guard.decide(bash("git restore a.txt inner", repo), repo) is None
    assert guard.decide(bash("cd folder && git checkout -- ../a.txt", repo), repo) is None
    assert not ran.exists()


@pytest.mark.parametrize(
    "command",
    [
        "git checkout -- a.txt",
        "git restore --staged a.txt",
        "git checkout main",
        "git restore --source HEAD",
        "git push origin main",
        "git push -u origin main",
        "git rebase --abort",
        "git commit -m 'fix: rebase the docs, then --amend nothing'",
        "git reset HEAD a.txt",
        "git reflog",
        "git reflog show main",
        "git clean -nd",
        "git clean --dry-run -fd",
        "git stash list",
        "git stash push -m later",
        "git branch -d merged",
        "git branch --delete merged",
        "git branch -vv --list",
        "git branch --list --format=short",
        "git status",
        "git -C repo",
        "git --no-pager log",
        "git",
        "echo done",
    ],
)
def test_ordinary_commands_pass(tmp_path: Path, command: str) -> None:
    repo = new_repo(tmp_path / "repo")
    assert guard.decide(bash(command, repo), repo) is None


def test_other_tools_pass() -> None:
    assert guard.decide(call("Write", file_path="a.txt", content="git push -f")) is None
    assert guard.decide({"tool_name": "Bash", "tool_input": "not a dict"}) is None


def test_the_hook_denies_with_the_reason(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(call("Bash", command="git push --force"))))
    assert guard.main(["history_guard.py", "hook"]) == 0
    assert "never force-push" in reason_of(capsys.readouterr().out)


@pytest.mark.parametrize("stdin", ["{bad", "[1]", ""])
def test_a_call_the_hook_cannot_read_is_refused(stdin: str, capsys: pytest.CaptureFixture[str]) -> None:
    assert calls.run(stdin, calls.denying(guard.decide)) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
