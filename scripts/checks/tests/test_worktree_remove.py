# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The WorktreeRemove hook removes an agent's worktree only once its branch is merged and nothing in it is unsaved."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from gitrepo import new_repo, run_git
from repo import ROOT

SCRIPT = ROOT / "scripts/worktree_remove.sh"


def worktree(repo: Path, name: str) -> Path:
    """A worktree as worktree_create.sh makes it: .claude/worktrees/<name> on branch worktree-<name>."""
    folder = repo / ".claude/worktrees" / name
    run_git(repo, "worktree", "add", "-q", "-b", f"worktree-{name}", str(folder), "HEAD")
    return folder


def remove(folder: Path) -> subprocess.CompletedProcess[str]:
    fields: dict[str, str] = {"hook_event_name": "WorktreeRemove", "worktree_path": str(folder)}
    event = json.dumps(fields)
    return subprocess.run(["bash", str(SCRIPT)], input=event, capture_output=True, text=True, check=False)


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
