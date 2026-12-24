# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a pull of the board names as new since the last one: the cards the design made ready and the issues with a
new comment, from what the last pull kept beside the task copy."""

from __future__ import annotations

from typing import TYPE_CHECKING

import pull_news
import pytest
import tasks_pull
from tasks_board import Said, Task

if TYPE_CHECKING:
    from pathlib import Path

    from parsing import Unparsed

DRAWN = Said("2026-12-20", "Drawn in `v2026.12.20.3`, shown on the Design view.")
OUT = Said(
    "2026-12-24",
    "The design for this is out: version `v2026.12.24` (take it by its tag and its release), from "
    "CodeStreamly/Vikha-design#218.",
)
ASKED = Said("2026-12-24", "Which records does the list hold?")
UNREADABLE = "what the last pull kept is not a record of the board"
NOT_AN_ENTRY = "an entry is not an issue's number with its folder, comments and last comment"


def task(number: int, folder: str, *said: Said) -> Task:
    """A task as a pull reads it: in `folder`, with the team's comments `said`, the oldest first."""
    return Task(number, f"Task {number}", "", folder, "", (), None, (), "2026-12-08", said)


def pulled(*tasks: Task) -> dict[int, pull_news.Mark] | Unparsed:
    """What a pull of `tasks` keeps, as the next pull reads it back."""
    return pull_news.seen(pull_news.kept(list(tasks)).encode())


def test_ac2_a_card_that_came_to_todo_from_the_design_view_is_named_with_the_version_tag_of_its_comment() -> None:
    before = pulled(task(612, "Design", DRAWN, OUT), task(7, "Backlog"))

    told = pull_news.news([task(612, "Backlog", DRAWN, OUT), task(7, "Backlog")], before)

    assert told == ["ready from the design: #612 (v2026.12.24)"]


def test_ac2_a_ready_card_a_blocker_holds_is_named_too_and_one_without_a_tag_says_so() -> None:
    before = pulled(task(613, "Design"), task(612, "Design", DRAWN, ASKED))

    told = pull_news.news([task(613, "Blocked"), task(612, "Backlog", DRAWN, ASKED)], before)

    assert told == ["ready from the design: #612 (v2026.12.20.3), #613 (no version tag in its comments)"]


def test_ac2_a_card_that_stays_with_the_design_or_never_was_there_or_is_taken_already_is_not_named() -> None:
    before = pulled(task(1, "Design"), task(2, "Backlog"), task(3, "Design"), task(4, "Design"))

    told = pull_news.news([task(1, "Design"), task(2, "Blocked"), task(3, "In Progress"), task(4, "Done")], before)

    assert told == ["nothing new since the last pull"]


def test_ac3_an_issue_that_got_a_comment_since_the_last_pull_is_named() -> None:
    before = pulled(task(608, "In Progress", DRAWN), task(380, "Backlog"), task(9, "Done", OUT))
    board = [task(608, "In Progress", DRAWN, ASKED), task(9, "Done", OUT), task(380, "Backlog", ASKED)]

    told = pull_news.news(board, before)

    assert told == ["a new comment: #380, #608"]


def test_ac3_an_issue_filed_since_the_last_pull_is_named_only_when_it_has_a_comment() -> None:
    before = pulled(task(1, "Backlog"))

    told = pull_news.news([task(1, "Backlog"), task(614, "Backlog"), task(615, "Design", ASKED)], before)

    assert told == ["a new comment: #615"]


def test_ac3_a_comment_past_the_hundred_a_pull_reads_is_still_seen_as_new() -> None:
    hundred = [Said("2026-12-20", f"Note {n}") for n in range(100)]
    before = pulled(task(608, "In Progress", *hundred))

    told = pull_news.news([task(608, "In Progress", *hundred[1:], ASKED)], before)

    assert told == ["a new comment: #608"]


def test_ac3_a_comment_taken_away_is_not_a_new_one() -> None:
    before = pulled(task(608, "In Progress", DRAWN, ASKED))

    told = pull_news.news([task(608, "In Progress", DRAWN)], before)

    assert told == ["nothing new since the last pull"]


def test_a_card_that_is_ready_and_has_a_new_comment_is_named_in_both_lines() -> None:
    before = pulled(task(612, "Design", DRAWN))

    told = pull_news.news([task(612, "Backlog", DRAWN, OUT)], before)

    assert told == ["ready from the design: #612 (v2026.12.24)", "a new comment: #612"]


def test_ac4_when_nothing_came_since_the_last_pull_one_line_says_so() -> None:
    board = [task(612, "Backlog", DRAWN, OUT), task(7, "Design"), task(8, "Done")]

    assert pull_news.news(board, pulled(*board)) == ["nothing new since the last pull"]


def test_a_pull_says_what_came_and_keeps_what_it_saw_for_the_next_one(tmp_path: Path) -> None:
    (tmp_path / "Docs/Tasks").mkdir(parents=True)

    first = tasks_pull.told(tmp_path, [task(612, "Design", DRAWN), task(380, "Backlog")])
    second = tasks_pull.told(tmp_path, [task(612, "Backlog", DRAWN, OUT), task(380, "Backlog")])
    third = tasks_pull.told(tmp_path, [task(612, "Backlog", DRAWN, OUT), task(380, "Backlog")])

    assert first == ["no earlier pull to compare with"]
    assert second == ["ready from the design: #612 (v2026.12.24)", "a new comment: #612"]
    assert third == ["nothing new since the last pull"]


@pytest.mark.parametrize(
    ("kept", "why"),
    [
        (b"not json", "not JSON: Expecting value at 0"),
        (b"\xff", "not UTF-8: invalid start byte"),
        (b"[]", "not a map of issues"),
        (b'{"612": ["Design", "two", ""]}', NOT_AN_ENTRY),
        (b'{"six": ["Design", 0, ""]}', NOT_AN_ENTRY),
    ],
)
def test_a_record_that_cannot_be_read_says_why_and_the_next_pull_compares_again(
    tmp_path: Path, kept: bytes, why: str
) -> None:
    (tmp_path / "Docs/Tasks").mkdir(parents=True)
    (tmp_path / pull_news.SEEN).write_bytes(kept)
    board = [task(612, "Backlog", DRAWN, OUT)]

    first = tasks_pull.told(tmp_path, board)
    second = tasks_pull.told(tmp_path, board)

    assert first == [f"{UNREADABLE}: {why}"]
    assert second == ["nothing new since the last pull"]


def test_what_a_pull_saw_is_never_read_or_written_through_a_link(tmp_path: Path) -> None:
    (tmp_path / "Docs/Tasks").mkdir(parents=True)
    elsewhere = tmp_path / "elsewhere.json"
    elsewhere.write_text(pull_news.kept([task(612, "Design")]), encoding="utf-8")
    place = tmp_path / pull_news.SEEN
    place.symlink_to(elsewhere)

    told = tasks_pull.told(tmp_path, [task(612, "Backlog")])

    assert told == ["no earlier pull to compare with"]
    assert not place.is_symlink()
    assert pull_news.seen(place.read_bytes()) == {612: pull_news.Mark("Backlog", 0, "")}
    assert pull_news.seen(elsewhere.read_bytes()) == {612: pull_news.Mark("Design", 0, "")}
