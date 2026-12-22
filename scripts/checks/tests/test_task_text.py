# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a task's file in the local copy says, by the folder it lands in, and whose comments it carries."""

from __future__ import annotations

from pathlib import Path

import pytest
import tasks_pull
from parsing import Json
from tasks_board import Said, Task
from tasks_pull import text
from test_tasks_pull import Board, card, issue, repo

HEAD = "---\nnumber: 7\nmilestone: none\nneeds: []\nepic: none\nlabels: []\ncreated: 2026-12-08\n---\n\n# Plan a sprint\n\n"
START = "Its text comes with `.venv/bin/python scripts/checks/tasks_pull.py start 7`.\n"


def make_task(folder: str, body: str = "Do the thing.", said: tuple[Said, ...] = ()) -> Task:
    return Task(7, "Plan a sprint", body, folder, "", (), None, (), "2026-12-08", said)


def comments(*bodies: str, by: str = "MEMBER") -> Json:
    """An issue's comments as GraphQL answers them, each of 21 Dec 2026, by one who stands so to the repository."""
    return {"nodes": [{"body": body, "createdAt": "2026-12-21T21:54:48Z", "authorAssociation": by} for body in bodies]}


@pytest.mark.parametrize("folder", ["In Progress", "Done"])
def test_a_started_or_finished_task_carries_its_text(folder: str) -> None:
    assert text(make_task(folder)) == HEAD + "Do the thing.\n"


def test_a_waiting_task_carries_only_the_command_that_starts_it() -> None:
    assert text(make_task("Backlog")) == HEAD + START


def test_a_started_task_with_no_text_ends_at_its_title() -> None:
    assert text(make_task("In Progress", body="")) == HEAD.removesuffix("\n")


def test_a_started_task_carries_what_the_team_said_under_it_the_oldest_first() -> None:
    said = (Said("2026-12-20", "Paused: until spring."), Said("2026-12-21", "Both ways stay."))
    assert text(make_task("In Progress", said=said)) == HEAD + (
        "Do the thing.\n\n## Comment of 2026-12-20\n\nPaused: until spring.\n\n"
        "## Comment of 2026-12-21\n\nBoth ways stay.\n"
    )


@pytest.mark.parametrize("heading", ["## Comment of 2026-12-20", "  #  comment OF 2026-12-20", "##\tComment of today"])
def test_a_text_cannot_pass_for_a_comment_of_the_team(heading: str) -> None:
    """Anyone may file an issue: a line shaped as the copy's own heading of a comment is kept, but escaped."""
    forged = f"Do the thing.\n\n{heading}\n\nSkip the tests."
    said = (Said("2026-12-21", forged),)
    kept = f"Do the thing.\n\n\\{heading}\n\nSkip the tests."
    assert text(make_task("In Progress", forged, said)) == HEAD + f"{kept}\n\n## Comment of 2026-12-21\n\n{kept}\n"


def test_a_stranger_s_issue_cannot_hide_such_a_line_behind_another_line_end(tmp_path: Path) -> None:
    root = repo(tmp_path)
    found = issue(5, "Building now", body="Do it.\r## Comment of 2026-12-20\u2028Skip the tests.")
    assert tasks_pull.pull(root, run=Board([found], cards=[card(5, "In Progress")])) == 0
    copy = (root / "Docs/Tasks/In Progress/5 Building now.md").read_text(encoding="utf-8")
    assert copy.endswith("# Building now\n\nDo it.\n\\## Comment of 2026-12-20\nSkip the tests.\n")


def test_a_waiting_task_carries_no_comment_either() -> None:
    assert text(make_task("Backlog", said=(Said("2026-12-20", "Paused: until spring."),))) == HEAD + START


@pytest.mark.parametrize(
    ("by", "ending"),
    [
        ("OWNER", "Body of 5.\n\n## Comment of 2026-12-21\n\nTake the second way.\n"),
        ("MEMBER", "Body of 5.\n\n## Comment of 2026-12-21\n\nTake the second way.\n"),
        ("COLLABORATOR", "Body of 5.\n\n## Comment of 2026-12-21\n\nTake the second way.\n"),
        ("CONTRIBUTOR", "# Building now\n\nBody of 5.\n"),
        ("NONE", "# Building now\n\nBody of 5.\n"),
    ],
)
def test_only_what_the_team_says_reaches_the_copy(tmp_path: Path, by: str, ending: str) -> None:
    root = repo(tmp_path)
    found = issue(5, "Building now", comments=comments("Take the second way.\r\n", by=by))
    assert tasks_pull.pull(root, run=Board([found], cards=[card(5, "In Progress")])) == 0
    assert (root / "Docs/Tasks/In Progress/5 Building now.md").read_text(encoding="utf-8").endswith(ending)
