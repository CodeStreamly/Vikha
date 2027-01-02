# SPDX-FileCopyrightText: 2027 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The last check of a release goes before the other long runs that wait, and nobody waits for it over an hour."""

from __future__ import annotations

import os
import re
from datetime import datetime, timedelta

import pytest
from turn_queue import Queue, both, kept, until


def ticket(queue: Queue, name: str, minutes: int) -> int:
    """A long run that has waited so many minutes, as its ticket says, until the file is closed: `<number> <mark>`."""
    number, _, mark = name.partition(" ")
    clock = (datetime.now().astimezone() - timedelta(minutes=minutes)).strftime("%H:%M")
    line = f"app: old, 6 of 8 places{mark}, waits since {clock}\n"
    return kept(queue.file.with_name("heavy.turn.d") / number, line.encode())


def test_it_goes_before_those_that_wait_and_after_the_one_that_runs(queue: Queue) -> None:
    queue.hold()
    queue.waiting("early")
    queue.waiting("release", "--first")
    last = queue.waiting("late")
    queue.release()
    assert last.wait(20) == 0
    assert queue.said() == both("holder", "release", "early", "late")


def test_two_of_them_go_as_they_came(queue: Queue) -> None:
    queue.hold()
    queue.waiting("one", "--first")
    last = queue.waiting("two", "--first")
    queue.release()
    assert last.wait(20) == 0
    assert queue.said() == both("holder", "one", "two")


@pytest.mark.parametrize(("minutes", "is_passed"), [(58, True), (61, False)])
def test_whoever_has_waited_an_hour_is_not_passed(queue: Queue, minutes: int, is_passed: bool) -> None:
    old = ticket(queue, "000001", minutes)
    release = queue.held("release", "--first")
    if is_passed:
        until(lambda: queue.went("release"))
    else:
        said = release.stderr
        assert said is not None
        assert said.readline().startswith("Waiting for a turn, 1 before this one. First: app: old")
    os.close(old)
    queue.release()
    assert (release.wait(20), queue.said()) == (0, both("release"))


def test_one_that_came_later_is_waited_for_by_those_it_goes_before(queue: Queue) -> None:
    release = ticket(queue, "000007 , goes first", 3)
    queue.waiting("early")
    assert not queue.went("early")
    os.close(release)
    until(lambda: queue.went("early"))


def test_the_list_names_them_in_the_order_they_go(queue: Queue) -> None:
    queue.hold()
    queue.waiting("early")
    queue.waiting("release", "--first", "--minutes", "9")
    lines = [re.sub(r" since .*", "", line.split(": ")[1]) for line in queue.listed().splitlines()]
    assert lines == [
        "holder, 6 of 8 places, runs",
        "release, 6 of 8 places, goes first, about 9 min, waits",
        "early, 6 of 8 places, waits",
    ]


def test_the_share_of_the_one_that_goes_next_is_what_the_short_ones_leave_room_for(queue: Queue) -> None:
    queue.hold()
    queue.waiting("small", "--places", "1")
    queue.waiting("release", "--first")
    queue.short("a")
    queue.waiting("b", "--short")
    assert not queue.went("b")
