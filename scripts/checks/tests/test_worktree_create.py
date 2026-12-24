# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The WorktreeCreate hook makes a worktree whose app settings reach the main copy's git-ignored workspace."""

from __future__ import annotations

import subprocess
from pathlib import Path

from gitrepo import new_repo, run_git, write_file
from worktrees import run_hook

MAIN_ENV = "VIKHA_TEAM=./.workspace/team\nVIKHA_BACKUPS=./.workspace/backups\nVIKHA_SECRETS=./web/secrets\nPORT=63200\n"


def repo_with_env(where: Path) -> Path:
    """A repository with a stub setup.sh and the main copy's git-ignored apps/gantt/.env."""
    repo = new_repo(where)
    (repo / "scripts").mkdir()
    (repo / "scripts/setup.sh").write_text("exit 0\n")
    (repo / "apps/gantt").mkdir(parents=True)
    (repo / "apps/gantt/README.md").write_text("the app\n")
    run_git(repo, "add", "scripts/setup.sh", "apps/gantt/README.md")
    run_git(repo, "commit", "-q", "-m", "setup")
    (repo / "apps/gantt/.env").write_text(MAIN_ENV)
    return repo


def create(repo: Path, name: str, folder: Path | None = None) -> subprocess.CompletedProcess[str]:
    """The hook as Claude Code calls it for the project `repo`, from the session's folder (the project when none)."""
    event = {"hook_event_name": "WorktreeCreate", "name": name, "cwd": str(folder or repo)}
    return run_hook("worktree_create.sh", event, repo)


def test_workspace_folders_point_at_the_main_copy_and_tracked_ones_stay_relative(tmp_path: Path) -> None:
    repo = repo_with_env(tmp_path / "repo")
    done = create(repo, "vk-9")
    env = (repo / ".claude/worktrees/vk-9/apps/gantt/.env").read_text()
    assert (done.returncode, done.stdout.strip()) == (0, str(repo / ".claude/worktrees/vk-9"))
    assert env == (
        f"VIKHA_TEAM={repo}/apps/gantt/.workspace/team\n"
        f"VIKHA_BACKUPS={repo}/apps/gantt/.workspace/backups\n"
        "VIKHA_SECRETS=./web/secrets\n"
        "PORT=63200\n"
    )


def test_an_existing_worktree_env_is_left_as_it_is(tmp_path: Path) -> None:
    repo = repo_with_env(tmp_path / "repo")
    create(repo, "vk-10")
    kept = repo / ".claude/worktrees/vk-10/apps/gantt/.env"
    kept.write_text("VIKHA_BACKUPS=\n")
    done = create(repo, "vk-10")
    assert (done.returncode, kept.read_text()) == (0, "VIKHA_BACKUPS=\n")


def test_the_worktree_is_made_in_the_project_wherever_the_session_s_folder_is(tmp_path: Path) -> None:
    repo, elsewhere = repo_with_env(tmp_path / "repo"), repo_with_env(tmp_path / "elsewhere")
    done = create(repo, "vk-11", elsewhere)
    assert (done.returncode, done.stdout.strip()) == (0, str(repo / ".claude/worktrees/vk-11"))
    assert not (elsewhere / ".claude").exists()


def test_the_script_reads_the_event_with_python_s_own_modules_only(tmp_path: Path) -> None:
    repo, session = repo_with_env(tmp_path / "repo"), tmp_path / "session"
    write_file(session, "json.py", f"open({str(tmp_path / 'ran')!r}, 'w').close()\n")
    done = create(repo, "vk-12", session)
    assert (done.returncode, (tmp_path / "ran").exists()) == (0, False)
