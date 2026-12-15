"""The dev-env stage reads `export` lines and follows links out of the invented workspace (VK-63 point 6)."""

from __future__ import annotations

from pathlib import Path

from dev_env import outside

GANTT = Path("/work/vikha/apps/gantt")
TAIL = "is outside apps/gantt/seed and apps/gantt/.workspace"


def test_an_exported_folder_is_read() -> None:
    assert outside("export VIKHA_TEAM=/Users/dana/acme/team\n", GANTT) == [
        f"apps/gantt/.env: VIKHA_TEAM=/Users/dana/acme/team {TAIL}"
    ]


def test_an_exported_folder_inside_the_seed_passes() -> None:
    assert outside("export VIKHA_TEAM=./seed/team\n", GANTT) == []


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
