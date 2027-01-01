# SPDX-FileCopyrightText: 2027 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Short runs in the one queue of this machine: how many go at once, and beside a long one (VH-931)."""

from __future__ import annotations

import os
import re
import sys

import pytest
from turn_queue import TOOL, Queue, kept, told, until

FOUR = ("one", "two", "three", "four")


def test_ac1_the_list_names_each_run_with_its_share_the_long_ones_first(queue: Queue) -> None:
    queue.short("quick")
    queue.held("set", "--places", "5", "--minutes", "9")
    queue.waiting("gate")
    queue.waiting("late", "--short")
    said = [re.sub(r" since \d\d:\d\d \(\d min\)$", "", line) for line in queue.listed().splitlines()]
    project = said[0].split(": ")[0].removeprefix("1. ")
    assert said == [
        f"1. {project}: set, 5 of 8 places, about 9 min, runs",
        f"2. {project}: gate, 6 of 8 places, waits",
        f"Short 1. {project}: quick, 2 of 8 places, runs",
        f"Short 2. {project}: late, 2 of 8 places, waits",
    ]


def test_ac2_four_short_ones_go_at_once_and_the_fifth_waits_for_one_of_them(queue: Queue) -> None:
    queue.short(*FOUR)
    queue.waiting("five", "--short")
    before = queue.went("five")
    queue.release("two")
    until(lambda: queue.went("five"))
    assert (before, "one out" in queue.said()) == (False, False)


def test_ac2_a_short_one_waits_for_those_that_came_before_it_though_there_is_room(queue: Queue) -> None:
    earlier = kept(queue.file.with_name("heavy.turn.d") / "short/000001", b"app: a check, waits since 10:00")
    queue.waiting("late", "--short")
    before = queue.went("late")
    os.close(earlier)
    until(lambda: queue.went("late"))
    assert before is False


def test_ac2_two_long_ones_never_go_together_whatever_the_short_ones_do(queue: Queue) -> None:
    queue.held("set", "--places", "5")
    until(lambda: queue.went("set"))
    queue.waiting("other", "--places", "1")
    queue.short("quick")
    queue.release("quick")
    until(lambda: "quick out" in queue.said())
    before = queue.went("other")
    queue.release("set")
    until(lambda: queue.went("other"))
    assert (before, queue.said().index("set out") < queue.said().index("other in")) == (False, True)


@pytest.mark.parametrize(("places", "beside"), [("6", 1), ("5", 1), ("4", 2), ("3", 2), ("2", 3), ("1", 3)])
def test_ac3_beside_a_long_one_go_as_many_as_it_leaves_room_for(queue: Queue, places: str, beside: int) -> None:
    queue.held("long", "--places", places)
    until(lambda: queue.went("long"))
    queue.short(*FOUR[:beside])
    queue.waiting("more", "--short")
    assert not queue.went("more")


def test_ac3_a_long_one_at_the_head_waits_for_those_already_going_and_for_no_others(queue: Queue) -> None:
    queue.short(*FOUR)
    queue.waiting("mutants")
    queue.waiting("five", "--short")
    queue.release("one", "two")
    until(lambda: {"one out", "two out"} <= set(queue.said()))
    before = (queue.went("mutants"), queue.went("five"))
    queue.release("three")
    until(lambda: queue.went("mutants"))
    queue.waiting("six", "--short")
    assert (before, queue.went("five"), "four out" in queue.said()) == ((False, False), False, False)


def test_ac3_a_run_by_the_file_alone_leaves_room_for_one(queue: Queue) -> None:
    file = kept(queue.file, b"app: an older run, 2 of 8 places, runs since 10:00")
    queue.short("one")
    queue.waiting("two", "--short")
    before = queue.went("two")
    os.close(file)
    until(lambda: queue.went("two"))
    assert before is False


def test_ac3_a_ticket_of_an_older_copy_that_names_no_places_leaves_room_for_one(queue: Queue) -> None:
    ticket = kept(queue.file.with_name("heavy.turn.d") / "000001", b"app: an older run, runs since 10:00")
    queue.short("one")
    queue.waiting("two", "--short")
    os.close(ticket)
    until(lambda: queue.went("two"))
    assert "one out" not in queue.said()


@pytest.mark.parametrize("kind", ["--short", "--places=6"])
def test_the_places_of_one_that_was_killed_are_free_at_once(queue: Queue, kind: str) -> None:
    others = queue.short("one") if kind == "--places=6" else queue.short("one", "two", "three")
    killed = queue.held("killed", kind)
    until(lambda: queue.went("killed"))
    queue.waiting("next", "--short")
    killed.kill()
    until(lambda: queue.went("next"))
    assert [run.poll() for run in others] == [None] * len(others)


@pytest.mark.parametrize("options", [[], ["--short"]])
def test_a_run_inside_one_that_has_its_places_waits_for_nobody_and_takes_no_more(
    queue: Queue, options: list[str]
) -> None:
    queue.short("quick")
    inside = [sys.executable, "-I", str(TOOL), *options, "--", sys.executable, "-I", str(TOOL), "--list"]
    said = queue.start("--what", "gate", "--", *inside).communicate(timeout=20)[0].splitlines()
    assert [line.split(", runs")[0].split(": ")[1] for line in said] == [
        "gate, 6 of 8 places",
        "quick, 2 of 8 places",
    ]


@pytest.mark.parametrize("lane", ["light-a.turn", "light-b.turn"])
def test_a_light_lane_of_before_means_a_short_run_in_the_one_queue(queue: Queue, lane: str) -> None:
    queue.hold()
    queue.env["HEAVY_TURN"] = str(queue.file.with_name(lane))
    run = queue.held("quick")
    said = told(run)
    until(lambda: queue.went("quick"))
    assert (f"python3 -I {TOOL} --short -- " in said, queue.listed().count(" of 8 places, runs since ")) == (True, 2)


@pytest.mark.parametrize("options", [["--places", "7"], ["--places", "0"]])
def test_more_places_than_a_run_may_have_are_refused(queue: Queue, options: list[str]) -> None:
    run = queue.start(*options, "--", "echo", "ran")
    assert (run.communicate(timeout=20)[0], run.returncode) == ("", 2)


def test_a_short_run_goes_also_where_no_place_can_be_taken(queue: Queue) -> None:
    folder = queue.file.with_name("heavy.turn.d")
    folder.mkdir()
    (folder / "short").write_text("no folder")
    out, said = queue.start("--short", "--", "echo", "ran").communicate(timeout=20)
    assert (out, "No turn is taken" in said) == ("ran\n", True)


def test_a_command_of_several_lines_is_seen_to_go_as_any_other(queue: Queue) -> None:
    script = f'\necho "lines in" >> "{queue.log}"\nuntil [ -e "{queue.go}" ]; do sleep 0.02; done'
    queue.start("--short", "--", "sh", "-c", script)
    until(lambda: queue.went("lines"))
    queue.short("more")
    assert queue.listed().count(", 2 of 8 places, runs since ") == 2
