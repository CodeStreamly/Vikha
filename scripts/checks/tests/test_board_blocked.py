# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A task is Blocked exactly while an issue it needs is not done: Todo holds only what can be taken now. The board is a
fake that records the Status each card is set to."""

from __future__ import annotations

from dataclasses import dataclass, field

import board_blocked
import pytest
from parsing import Unparsed
from tasks_board import Task


def make_task(number: int, folder: str, needs: tuple[int, ...] = ()) -> Task:
    return Task(number, f"Task {number}", "", folder, "", needs, None, (), "2026-12-16")


@dataclass
class FakeMoves:
    """Records each move; refuses every one when `refuse` is set."""

    refuse: str = ""
    moved: list[tuple[int, str]] = field(default_factory=list)

    def __call__(self, number: int, status: str) -> Unparsed | None:
        if self.refuse:
            return Unparsed(self.refuse)
        self.moved.append((number, status))
        return None


@pytest.mark.parametrize(
    "case",
    [
        (make_task(2, "Backlog", (1,)), "Blocked", [(2, "Blocked")]),  # its blocker is open: out of Todo
        (make_task(2, "Blocked", (3,)), "Backlog", [(2, "Todo")]),  # its blocker is done: back to Todo
        (make_task(2, "Blocked", (1, 3)), "Blocked", []),  # one blocker still open: stays
        (make_task(2, "Backlog", (3,)), "Backlog", []),  # blockers done: can be taken now
        (make_task(2, "Backlog"), "Backlog", []),  # nothing blocks it
        (make_task(2, "Paused", (1,)), "Paused", []),  # put aside by hand: left as it is
        (make_task(2, "In Progress", (1,)), "In Progress", []),  # already started: left as it is
    ],
)
def test_a_task_is_blocked_exactly_while_an_issue_it_needs_is_not_done(case: tuple[Task, str, list[object]]) -> None:
    task, folder, moves = case
    board = [make_task(1, "In Progress"), make_task(3, "Done"), task]
    fake = FakeMoves()
    regrouped = board_blocked.regroup(board, fake)
    assert not isinstance(regrouped, Unparsed)
    assert [t.folder for t in regrouped] == ["In Progress", "Done", folder]
    assert fake.moved == moves


def test_a_move_the_board_refuses_leaves_the_copy_as_it_was() -> None:
    board = [make_task(1, "Backlog"), make_task(2, "Backlog", (1,))]
    assert board_blocked.regroup(board, FakeMoves(refuse="no token")) == Unparsed("#2 is not Blocked: no token")
