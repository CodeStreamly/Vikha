# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commit gate reads a copy with git told its folders: nothing inside the copy names a program, a config or a git
folder for it, and a copy that holds another repository has no fingerprint."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

import commit_gate as gate
import pytest
from gitrepo import new_repo, run_git, write_file
from programs import another_repository, git_folder_of, held_inside, main_and_worktree, with_a_program
from repo import ROOT
from test_commit_gate import payload

HELD = (
    "commit gate (commit): its index holds another repository, whose files would not go with it (inner): move it out "
    "of the copy, and take it out of the index with `git rm --cached inner`."
)
NOT_GITS = "commit gate (commit): its .git file is not the one git made."
LED_ASTRAY = "commit gate (commit): its git folder names another one, or has a config of its own."


def test_a_commit_in_a_main_copy_that_holds_another_repository_waits_until_it_is_out(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    gate.record(repo)
    ran = held_inside(repo, tmp_path)
    assert (gate.hook(payload("git commit -m x", repo), repo), ran.exists()) == (HELD, False)
    (repo / "inner").rename(tmp_path / "moved-out")
    (repo / ".gitmodules").unlink()
    run_git(repo, "rm", "-q", "--cached", "inner")
    assert gate.hook(payload("git commit -m x", repo), repo) is None


def test_the_gate_stops_before_its_first_stage_in_a_copy_that_holds_another_repository(tmp_path: Path) -> None:
    repo, tools = new_repo(tmp_path / "repo"), tmp_path / "tools"
    (repo / "scripts/checks").mkdir(parents=True)
    for code in (ROOT / "scripts/quality.sh", *(ROOT / "scripts/checks").glob("*.py")):
        shutil.copy2(code, repo / code.relative_to(ROOT))
    (repo / ".venv/bin").mkdir(parents=True)
    (repo / ".venv/bin/python").symlink_to(Path(sys.executable).resolve())
    for tool in ("uv", "pnpm", "claude", "docker", "supabase"):
        write_file(tools, tool, "#!/bin/sh\n").chmod(0o755)
    ran = held_inside(repo, tmp_path)
    env = {**os.environ, "PATH": f"{tools}:{os.environ['PATH']}", "TEST_DATABASE_URL": "none"}
    call = ["bash", "scripts/quality.sh", "--full"]
    done = subprocess.run(call, cwd=repo, env=env, capture_output=True, text=True, check=False)
    stages = [log.name for log in (repo / ".quality-reports").glob("*.log")]
    assert (done.returncode, stages, ran.exists()) == (1, [], False)
    assert "commit gate: its index holds another repository" in done.stderr


def test_a_commit_in_a_worktree_that_holds_another_repository_waits_too(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    gate.record(worktree)
    ran = held_inside(worktree, tmp_path)
    assert (gate.hook(payload("git commit -m x", worktree), main), ran.exists()) == (HELD, False)


def test_another_repository_the_index_does_not_hold_yet_is_refused_since_a_commit_of_everything_takes_it_in(
    tmp_path: Path,
) -> None:
    repo = new_repo(tmp_path / "repo")
    gate.record(repo)
    ran = with_a_program(new_repo(repo / "inner"), tmp_path)
    assert (gate.hook(payload("git commit -m x", repo), repo), ran.exists()) == (HELD, False)


def test_files_git_cannot_take_in_are_no_green_tree(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    gate.record(repo)
    run_git(repo, "init", "-q", "empty")  # a repository with no commit: git stops on it
    reason = gate.verdict(repo, "commit")
    assert reason is not None
    assert reason.startswith("git add failed: error: 'empty/' does not have a commit checked out")


def git_file(_main: Path, worktree: Path, other: Path) -> None:
    write_file(worktree, ".git", f"gitdir: {other}/.git\n")


def common_folder(main: Path, _worktree: Path, other: Path) -> None:
    write_file(git_folder_of(main), "commondir", f"{other}/.git\n")


def own_config(main: Path, _worktree: Path, other: Path) -> None:
    run_git(main, "config", "extensions.worktreeConfig", "true")
    write_file(git_folder_of(main), "config.worktree", (other / ".git/config").read_text())


def back_pointer(main: Path, _worktree: Path, other: Path) -> None:
    write_file(git_folder_of(main), "gitdir", f"{other}/.git\n")


@pytest.mark.parametrize(
    ("changed", "why"),
    [(git_file, NOT_GITS), (common_folder, LED_ASTRAY), (own_config, LED_ASTRAY), (back_pointer, NOT_GITS)],
)
def test_a_worktree_whose_folders_do_not_name_each_other_is_not_read(
    tmp_path: Path, changed: Callable[[Path, Path, Path], None], why: str
) -> None:
    main, worktree = main_and_worktree(tmp_path)
    gate.record(worktree)
    other, ran = another_repository(tmp_path)
    changed(main, worktree, other)
    assert (gate.hook(payload("git commit -m x", worktree), main), ran.exists()) == (why, False)


def test_the_tree_and_the_record_of_a_copy_that_holds_another_repository_fail_with_the_reason(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = new_repo(tmp_path / "repo")
    monkeypatch.setattr(gate, "ROOT", repo)
    ran = held_inside(repo, tmp_path)
    assert (gate.main(["tree"]), gate.main(["record"])) == (1, 1)
    out, err = capsys.readouterr()
    assert (out, err.count("commit gate: its index holds another repository")) == ("", 2)
    assert not (repo / ".quality-reports/green").exists()
    assert not ran.exists()


def test_the_caller_s_git_variables_never_choose_the_folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    repo = new_repo(tmp_path / "repo")
    tree = gate.worktree_tree(repo)
    monkeypatch.setenv("GIT_DIR", str(tmp_path / "elsewhere"))
    monkeypatch.setenv("GIT_WORK_TREE", str(tmp_path))
    assert (gate.worktree_tree(repo), gate.head_tree(repo)) == (tree, tree)
    assert gate.record(repo) == 0


def test_a_commit_in_another_repository_inside_a_copy_is_not_this_gate_s(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    inner = new_repo(repo / "ignored/inner")
    assert gate.hook(payload("git commit -m x", inner), repo) is None
    assert gate.hook(payload("git push", inner), repo) is not None  # a push runs only from the main copy


@pytest.mark.parametrize("head", [None, "", "nothing git reads\n"])
def test_a_folder_that_only_looks_like_a_repository_is_judged_in_the_copy_git_works_in(
    tmp_path: Path, head: str | None
) -> None:
    repo = new_repo(tmp_path / "repo")
    for name in ("objects", "refs"):
        (repo / "ignored/.git" / name).mkdir(parents=True)
    if head is not None:
        write_file(repo, "ignored/.git/HEAD", head)
    assert run_git(repo / "ignored", "rev-parse", "--show-toplevel") == str(repo)
    assert gate.hook(payload("git commit -m x", repo / "ignored"), repo) is not None


def test_one_folder_spelled_another_way_is_still_the_copy(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (tmp_path / "link").symlink_to(repo)
    spelled = [tmp_path / "link", *(path for path in [tmp_path / "REPO"] if path.is_dir())]  # a disk without cases
    assert [gate.hook(payload("git commit -m x", path), repo) is None for path in spelled] == [False] * len(spelled)
