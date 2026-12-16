# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a task's file in the local copy says, by the folder it lands in."""

import pytest
from tasks_board import Task
from tasks_pull import text

HEAD = "---\nnumber: 7\nmilestone: none\nneeds: []\nepic: none\nlabels: []\ncreated: 2026-12-08\n---\n\n# Plan a sprint\n\n"
START = "Its text comes with `.venv/bin/python scripts/checks/tasks_pull.py start 7`.\n"


def make_task(folder: str, body: str = "Do the thing.") -> Task:
    return Task(7, "Plan a sprint", body, folder, "", (), None, (), "2026-12-08")


@pytest.mark.parametrize("folder", ["In Progress", "Done"])
def test_a_started_or_finished_task_carries_its_text(folder: str) -> None:
    assert text(make_task(folder)) == HEAD + "Do the thing.\n"


def test_a_waiting_task_carries_only_the_command_that_starts_it() -> None:
    assert text(make_task("Backlog")) == HEAD + START


def test_a_started_task_with_no_text_ends_at_its_title() -> None:
    assert text(make_task("In Progress", body="")) == HEAD.removesuffix("\n")
