# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Development runs on the invented workspace only (VK-54): scripts/checks/dev_env.py.

A dev `.env` whose folders point outside `apps/gantt/.workspace/` would load a team's real data into development; the
check names each such folder. The `.env` texts here are written out by hand.
"""

from __future__ import annotations

from pathlib import Path

from dev_env import FOLDERS, outside
from repo import ROOT

GANTT = Path("/work/vikha/apps/gantt")


def test_the_example_file_points_only_at_the_workspace() -> None:
    text = (ROOT / "apps/gantt/.env.example").read_text(encoding="utf-8")
    assert outside(text, ROOT / "apps/gantt") == []


def test_a_folder_in_a_team_s_own_tree_is_named() -> None:
    text = "VIKHA_TEAM=./.workspace/team\nVIKHA_FINANCE=/Users/dana/acme/finance\n"
    assert outside(text, GANTT) == [
        "apps/gantt/.env: VIKHA_FINANCE=/Users/dana/acme/finance is outside apps/gantt/.workspace"
    ]


def test_a_relative_folder_that_climbs_out_is_named() -> None:
    text = "VIKHA_BACKUPS=./.workspace/../../acme/backups\n"
    assert outside(text, GANTT) == [
        "apps/gantt/.env: VIKHA_BACKUPS=./.workspace/../../acme/backups is outside apps/gantt/.workspace"
    ]


def test_quotes_comments_and_other_keys_are_read_past() -> None:
    text = '# a comment\nATLASSIAN_SITE=acme.example\nVIKHA_SECRETS="./.workspace/secrets"\nVIKHA_TEAM=\n'
    assert outside(text, GANTT) == []


def test_a_folder_named_like_the_workspace_but_beside_it_and_the_retired_seed_are_named() -> None:
    text = "VIKHA_TEAM=./.workspace-real/team\nVIKHA_FINANCE=./seed/finance\n"
    assert outside(text, GANTT) == [
        "apps/gantt/.env: VIKHA_TEAM=./.workspace-real/team is outside apps/gantt/.workspace",
        "apps/gantt/.env: VIKHA_FINANCE=./seed/finance is outside apps/gantt/.workspace",
    ]


def test_the_checked_keys_are_the_four_folders() -> None:
    assert FOLDERS == ("VIKHA_SECRETS", "VIKHA_TEAM", "VIKHA_FINANCE", "VIKHA_BACKUPS")
