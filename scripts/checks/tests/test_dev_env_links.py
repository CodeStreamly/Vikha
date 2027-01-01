# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The dev-env stage reads `export` lines, follows links out of the invented workspace (VK-63 point 6), and lets
a worktree use the main copy's workspace; the command reads the copy it stands in."""

from __future__ import annotations

from pathlib import Path

import dev_env
import pytest
from dev_env import main_copy, outside
from gitrepo import new_repo, run_git, write_file

GANTT = Path("/work/vikha/apps/gantt")
TAIL = "is outside apps/gantt/.workspace"


def test_an_exported_folder_is_read() -> None:
    assert outside("export VIKHA_TEAM=/Users/dana/acme/team\n", GANTT) == [
        f"apps/gantt/.env: VIKHA_TEAM=/Users/dana/acme/team {TAIL}"
    ]


def test_an_exported_folder_inside_the_workspace_passes() -> None:
    assert outside("export VIKHA_TEAM=./.workspace/team\n", GANTT) == []


def test_a_link_in_the_workspace_that_leads_out_is_named(tmp_path: Path) -> None:
    gantt, away = tmp_path / "gantt", tmp_path / "acme"
    (gantt / ".workspace").mkdir(parents=True)
    away.mkdir()
    (gantt / ".workspace" / "team").symlink_to(away)
    assert outside("VIKHA_TEAM=./.workspace/team\n", gantt) == [f"apps/gantt/.env: VIKHA_TEAM=./.workspace/team {TAIL}"]


def test_a_linked_workspace_whose_folder_stays_inside_passes(tmp_path: Path) -> None:
    gantt = tmp_path / "gantt"
    (gantt / ".workspace" / "team").mkdir(parents=True)
    (gantt / ".workspace" / "here").symlink_to(gantt / ".workspace" / "team")
    assert outside("VIKHA_TEAM=./.workspace/here\n", gantt) == []


WORKTREE_GANTT = Path("/work/vikha/.claude/worktrees/w1/apps/gantt")


def test_a_worktree_may_use_the_main_copy_s_workspace() -> None:
    # scripts/worktree_create.sh points a worktree's .env at the main copy's .workspace
    env = "VIKHA_BACKUPS=/work/vikha/apps/gantt/.workspace/backups\nVIKHA_TEAM=./.workspace/team\n"
    assert outside(env, WORKTREE_GANTT, GANTT) == []


def test_a_worktree_folder_outside_both_copies_is_named() -> None:
    assert outside("VIKHA_TEAM=/work/vikha/apps/gantt/team\n", WORKTREE_GANTT, GANTT) == [
        f"apps/gantt/.env: VIKHA_TEAM=/work/vikha/apps/gantt/team {TAIL}"
    ]


def test_the_main_copy_of_a_worktree_is_found(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    run_git(main, "worktree", "add", "-q", str(tmp_path / "w1"))
    assert (main_copy(tmp_path / "w1"), main_copy(main), main_copy(tmp_path)) == (main, None, None)


def test_the_command_judges_a_worktree_s_file_by_both_copies_and_a_copy_with_none_passes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    main, work = new_repo(tmp_path / "main"), tmp_path / "w1"
    run_git(main, "worktree", "add", "-q", str(work))
    monkeypatch.setattr(dev_env, "ROOT", work)
    assert dev_env.main() == 0
    away = tmp_path / "acme"
    env = f"VIKHA_BACKUPS={main}/apps/gantt/.workspace/backups\nVIKHA_TEAM={away}\n"
    write_file(work, "apps/gantt/.env", env)
    assert dev_env.main() == 1
    said = capsys.readouterr()
    assert said.err == f"apps/gantt/.env: VIKHA_TEAM={away} {TAIL}\n"
    assert said.out.splitlines() == [
        "no apps/gantt/.env: nothing to check",
        "apps/gantt/.env: 1 folders outside the invented workspace",
    ]
