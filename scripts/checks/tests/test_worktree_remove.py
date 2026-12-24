# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The WorktreeRemove hook removes an agent's worktree only once its branch is merged and nothing in it is unsaved."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from gitrepo import new_repo, run_git, write_file
from programs import another_repository, held_inside
from repo import ROOT
from worktrees import run_hook


def worktree(repo: Path, name: str) -> Path:
    """A worktree as worktree_create.sh makes it: .claude/worktrees/<name> on branch worktree-<name>."""
    folder = repo / ".claude/worktrees" / name
    run_git(repo, "worktree", "add", "-q", "-b", f"worktree-{name}", str(folder), "HEAD")
    return folder


def remove(folder: Path, session: Path = ROOT) -> subprocess.CompletedProcess[str]:
    """The hook as Claude Code calls it for the worktree, from the session's folder."""
    event = {"hook_event_name": "WorktreeRemove", "worktree_path": str(folder), "cwd": str(session)}
    return run_hook("worktree_remove.sh", event, ROOT)


def test_a_merged_clean_worktree_is_removed_and_its_branch_kept(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = worktree(repo, "vk-1")
    done = remove(folder)
    assert (done.returncode, folder.exists()) == (0, False)
    assert run_git(repo, "branch", "--list", "worktree-vk-1") == "worktree-vk-1"


def test_a_worktree_with_unmerged_commits_stays(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = worktree(repo, "vk-2")
    (folder / "b.txt").write_text("work\n")
    run_git(folder, "add", "b.txt")
    run_git(folder, "commit", "-q", "-m", "work")
    done = remove(folder)
    assert (done.returncode, folder.exists()) == (0, True)
    assert "is not merged into main" in done.stderr


def test_a_worktree_with_unsaved_files_stays(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = worktree(repo, "vk-3")
    (folder / "draft.txt").write_text("not committed\n")
    done = remove(folder)
    assert (done.returncode, folder.exists()) == (0, True)
    assert "holds uncommitted work" in done.stderr


def test_a_folder_outside_the_worktrees_is_never_touched(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    done = remove(repo)
    assert (done.returncode, (repo / "a.txt").exists()) == (0, True)
    assert "not an agent worktree" in done.stderr
    assert remove(tmp_path / "gone").returncode == 0


@pytest.mark.parametrize("pointer", [".git/worktrees/vk-4/commondir", ".claude/worktrees/vk-4/.git"])
def test_a_worktree_whose_folders_do_not_name_each_other_stays(tmp_path: Path, pointer: str) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = worktree(repo, "vk-4")
    other, ran = another_repository(tmp_path)
    write_file(repo, pointer, f"{'gitdir: ' if pointer.endswith('.git') else ''}{other}/.git\n")
    done = remove(folder)
    assert (done.returncode, folder.exists(), ran.exists()) == (0, True, False)
    assert "is not a copy git made" in done.stderr


def test_a_worktree_that_holds_another_repository_stays_and_that_one_is_not_looked_into(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = worktree(repo, "vk-5")
    ran = held_inside(folder, tmp_path)
    done = remove(folder)
    assert (done.returncode, folder.exists(), ran.exists()) == (0, True, False)
    assert "holds uncommitted work" in done.stderr


def test_the_script_reads_the_event_with_python_s_own_modules_only(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = worktree(repo, "vk-6")
    write_file(tmp_path, "session/json.py", f"open({str(tmp_path / 'ran')!r}, 'w').close()\n")
    done = remove(folder, tmp_path / "session")
    assert (done.returncode, folder.exists(), (tmp_path / "ran").exists()) == (0, False, False)
