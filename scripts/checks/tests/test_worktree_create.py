# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The WorktreeCreate hook makes a worktree whose app settings reach the main copy's git-ignored workspace."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from gitrepo import new_repo, run_git
from repo import ROOT

SCRIPT = ROOT / "scripts/worktree_create.sh"
MAIN_ENV = (
    "VIKHA_TEAM=./seed/team\nVIKHA_BACKUPS=./.workspace/backups\nVIKHA_SECRETS=./.workspace/secrets\nPORT=63200\n"
)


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


def create(repo: Path, name: str) -> subprocess.CompletedProcess[str]:
    fields: dict[str, str] = {"hook_event_name": "WorktreeCreate", "name": name}
    event = json.dumps(fields)
    return subprocess.run(["bash", str(SCRIPT)], input=event, cwd=repo, capture_output=True, text=True, check=False)


def test_workspace_folders_point_at_the_main_copy_and_tracked_ones_stay_relative(tmp_path: Path) -> None:
    repo = repo_with_env(tmp_path / "repo")
    done = create(repo, "vk-9")
    env = (repo / ".claude/worktrees/vk-9/apps/gantt/.env").read_text()
    assert (done.returncode, done.stdout.strip()) == (0, str(repo / ".claude/worktrees/vk-9"))
    assert env == (
        "VIKHA_TEAM=./seed/team\n"
        f"VIKHA_BACKUPS={repo}/apps/gantt/.workspace/backups\n"
        f"VIKHA_SECRETS={repo}/apps/gantt/.workspace/secrets\n"
        "PORT=63200\n"
    )


def test_an_existing_worktree_env_is_left_as_it_is(tmp_path: Path) -> None:
    repo = repo_with_env(tmp_path / "repo")
    create(repo, "vk-10")
    kept = repo / ".claude/worktrees/vk-10/apps/gantt/.env"
    kept.write_text("VIKHA_BACKUPS=\n")
    done = create(repo, "vk-10")
    assert (done.returncode, kept.read_text()) == (0, "VIKHA_BACKUPS=\n")
