# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Pausing a task: its card goes to Paused only after the issue's last comment says why, and a pull then keeps it there
whatever blocks it. The board is the fake `gh` of `test_tasks_pull`."""

from __future__ import annotations

from pathlib import Path

import pytest
import tasks_pull
from parsing import Json
from test_task_text import comments
from test_tasks_pull import Board, card, files, issue, repo


@pytest.mark.parametrize(
    "case",
    [
        (
            issue(15, "Alone", comments=comments("Paused: no longer true.", "Looks fine.")),
            "#15's last comment says no reason: gh issue comment 15 --body 'Paused: <why>' first",
        ),
        (issue(15, "Alone"), "#15's last comment says no reason: gh issue comment 15 --body 'Paused: <why>' first"),
        (issue(16, "Elsewhere"), "the board has no issue #15"),
    ],
)
def test_a_task_is_paused_only_with_its_reason(
    case: tuple[dict[str, Json], str], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    found, reason = case
    board = Board([found], cards=[card(15, "Todo")])
    assert tasks_pull.move(tasks_pull.Request(15, "pause"), repo(tmp_path), board) == 1
    assert capsys.readouterr().err == f"tasks pause: {reason}; the card did not move\n"
    assert [call for call in board.calls if "PATCH" in call] == []


def test_a_task_with_its_reason_is_let_through() -> None:
    found = issue(15, "Aside", comments=comments("Looks fine.", "Paused: until the first paid feature."))
    assert tasks_pull.refusal(Board([found]), tasks_pull.Request(15, "pause")) is None


def test_a_paused_task_stays_paused_while_its_blocker_is_open(tmp_path: Path) -> None:
    root = repo(tmp_path)
    board = Board(
        [issue(4, "Open"), issue(15, "Aside", blockedBy={"nodes": [{"number": 4}]})], cards=[card(15, "Paused")]
    )
    assert tasks_pull.pull(root, run=board) == 0
    assert files(root) == ["Backlog/4 Open.md", "Paused/15 Aside.md", "README.md"]
