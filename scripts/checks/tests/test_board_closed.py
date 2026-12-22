# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A closed issue's card ends where its close puts it: Done, Released with its version once a release carries it, or
Cancelled when it was closed as not planned or as a duplicate. The board is a fake that records each update."""

from __future__ import annotations

from datetime import UTC, datetime

import board_closed
import pytest
from board_fakes import FakeChanges
from parsing import Unparsed
from released import Releases
from tasks_board import Named, Node

RELEASES = Releases({3: "0.8.0"}, ((datetime(2026, 12, 10, 12, tzinfo=UTC), "0.4.1"),))
NONE = Releases({}, ())


def node(number: int, reason: str | None = "COMPLETED") -> Node:
    """An issue closed for `reason` after the release of 0.4.1, or open when it has none."""
    return Node(
        number=number,
        title=f"Task {number}",
        body="",
        state="OPEN" if reason is None else "CLOSED",
        stateReason=reason,
        createdAt="2026-12-08T09:00:00Z",
        authorAssociation="MEMBER",
        closedAt=None if reason is None else "2026-12-11T09:00:00Z",
        issueType=None,
        milestone=None,
        labels={"nodes": []},
        parent=None,
        blockedBy={"nodes": []},
        comments={"nodes": []},
    )


def epic(number: int) -> Node:
    """A closed epic: no task of its own."""
    found = node(number)
    found["issueType"] = Named(name="Epic")
    return found


def closed_before_the_release(number: int) -> Node:
    """An issue closed by hand, the day before 0.4.1 was released."""
    found = node(number)
    found["closedAt"] = "2026-12-09T09:00:00Z"
    return found


@pytest.mark.parametrize(
    "case",
    [
        (node(2), "In Progress", [(2, {"Status": "Done"})]),  # closed, no release yet
        (node(3), "In Progress", [(3, {"Status": "Released", "Release": "0.8.0"})]),  # closed and released
        (node(3), "Done", [(3, {"Status": "Released", "Release": "0.8.0"})]),  # a release came since
        (closed_before_the_release(4), "Done", [(4, {"Status": "Released", "Release": "0.4.1"})]),  # closed by hand
        (node(2, reason="NOT_PLANNED"), "Todo", [(2, {"Status": "Cancelled"})]),
        (node(2, reason="DUPLICATE"), "Done", [(2, {"Status": "Cancelled"})]),
        (node(2), "Done", []),  # already where it belongs
        (node(3), "Released", []),
        (node(2, reason="NOT_PLANNED"), "Cancelled", []),
        (node(2, reason=None), "In Progress", []),  # open: the person's place stays
        (epic(2), "In Progress", []),  # an epic is no task
    ],
)
def test_a_closed_issue_ends_where_its_close_puts_it(case: tuple[Node, str, list[object]]) -> None:
    found, status, updates = case
    fake = FakeChanges[dict[str, str]]()
    assert board_closed.settle([found], board_closed.Known({found["number"]: status}, RELEASES), fake) is None
    assert fake.made == updates


def test_a_closed_issue_with_no_card_is_left_off_the_board() -> None:
    fake = FakeChanges[dict[str, str]]()
    assert board_closed.settle([node(2)], board_closed.Known({}, NONE), fake) is None
    assert fake.made == []


def test_an_update_the_board_refuses_says_which_card() -> None:
    known = board_closed.Known({2: "In Progress"}, NONE)
    refused = board_closed.settle([node(2)], known, FakeChanges[dict[str, str]](refuse="HTTP 403"))
    assert refused == Unparsed("#2 is not Done: HTTP 403")
