# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The full check stands in the one queue of this machine, with its place, its name and its usual time (VH-904)."""

from __future__ import annotations

import re
from collections.abc import Iterator
from pathlib import Path

import pytest
from gate_starts import GOES, Gate, ended, let_on, until_said
from turn_queue import Queue, until

# A whole run as the gate writes it: 35 minutes of stages side by side, the longest 20, then 8 minutes one by one.
WHOLE = (
    "web:test\t0\t600\nserver:test\t1\t1200\ntest:scripts\t0\t300\ntest:traps\t0\t180\nimage\t0\t240\nrestore\t0\t60\n"
)


@pytest.fixture(name="gate")
def gate_in_the_queue(tmp_path: Path, queue: Queue) -> Iterator[Gate]:
    """The gate of a project called `app`, in the queue the tests of the program use."""
    folder = tmp_path / "app"
    (folder / ".git").mkdir(parents=True)
    (folder / ".quality-reports").mkdir()
    made = Gate(folder, has_program=True)
    made.env["VIKHA_TURN"] = str(queue.file)
    yield made
    made.end()


def named(queue: Queue) -> list[str]:
    """Who stands in the queue, by place and name."""
    return [re.sub(r", \d of 8 places|, (waits|runs) since .*", "", line) for line in queue.listed().splitlines()]


def test_ac1_it_stands_in_the_list_with_its_place_and_starts_when_its_turn_comes(gate: Gate, queue: Queue) -> None:
    queue.hold()
    run = gate.waiting()
    assert named(queue)[1] == "2. app: full check, goes first"
    queue.release()
    assert until_said(run, GOES) == GOES


def test_ac2_the_one_that_came_first_goes_first_whichever_project(gate: Gate, queue: Queue) -> None:
    queue.hold()
    run = gate.waiting("server:test", "image")
    late = queue.join("late")
    queue.release()
    until_said(run, GOES)
    assert (named(queue)[0], "late in" in queue.said()) == ("1. app: server:test image", False)
    ended(run)
    assert late.wait(10) == 0


def test_ac3_one_stopped_while_it_waits_is_gone_and_the_next_moves_up(gate: Gate, queue: Queue) -> None:
    queue.hold()
    run = gate.waiting()
    late = queue.held("late")
    before = [line.split(": ")[1] for line in named(queue)]
    run.terminate()
    run.wait(10)
    assert (before, [line.split(": ")[1] for line in named(queue)]) == (
        ["holder", "full check, goes first", "late"],
        ["holder", "late"],
    )
    queue.release()
    assert late.wait(10) == 0


def test_a_full_check_the_last_before_a_release_goes_before_those_that_wait(gate: Gate, queue: Queue) -> None:
    queue.hold()
    early = queue.waiting("early")
    run = gate.waiting()
    assert [line.split(": ")[1] for line in named(queue)] == ["holder", "full check, goes first", "early"]
    queue.release()
    assert until_said(run, GOES) == GOES
    assert "early in" not in queue.said()
    ended(run)
    assert early.wait(10) == 0


@pytest.mark.parametrize(
    "case",
    [
        ([], "full check, goes first"),
        (["--full"], "full check, goes first"),
        (["--mutation"], "full check --mutation"),
        (["--full", "image"], "image"),
    ],
)
def test_it_is_named_by_the_stages_asked_for(gate: Gate, queue: Queue, case: tuple[list[str], str]) -> None:
    stages, name = case
    gate.going(*stages)
    assert named(queue) == [f"1. app: {name}"]


@pytest.mark.parametrize(
    "case",
    [
        ([], WHOLE, "28 min"),
        (["server:test"], WHOLE, "20 min"),
        (["image", "restore"], WHOLE, "5 min"),
        ([], "web:test\t0\t600\n", ""),  # the last run was of one stage: it tells nothing of a whole one
        (["server:test"], "image\t0\t240\n", ""),
        (["--mutation"], WHOLE, ""),
        (["server:mutation-changed"], "server:mutation-changed\t0\t600\n", ""),  # a run by parts: only its last part
    ],
)
def test_it_says_how_long_it_usually_takes_where_the_last_run_tells(
    gate: Gate, queue: Queue, case: tuple[list[str], str, str]
) -> None:
    stages, table, minutes = case
    (gate.folder / ".quality-reports/run.tsv").write_text(table, encoding="utf-8")
    gate.going(*stages)
    _, _, told = named(queue)[0].partition(", about ")
    assert told == minutes


@pytest.mark.parametrize(
    "case",
    [
        ([], 6),
        (["--mutation"], 6),
        (["server:mutation-changed"], 6),
        (["image"], 6),
        (["server:test", "image"], 6),
        (["server:test"], 5),
        (["test:scripts"], 5),
    ],
)
def test_ac1_it_takes_the_most_places_and_one_set_of_tests_fewer(
    gate: Gate, queue: Queue, case: tuple[list[str], int]
) -> None:
    """AC1 of VH-931."""
    stages, places = case
    gate.going(*stages)
    assert f", {places} of 8 places, " in queue.listed()


def test_a_run_by_parts_lets_its_turn_go_and_goes_on_after_those_who_waited(gate: Gate, queue: Queue) -> None:
    run = gate.start("server:mutation-changed", "domain:mutation-changed", EXIT="75")
    goes = until_said(run, "runs, ")
    queue.held("short")
    let_on(run)
    until(lambda: "short in" in queue.said())
    until(lambda: ", part 2, begun " in queue.listed())
    queue.release()
    assert (goes, until_said(run, "runs, ")) == ("runs, 1 stages at a time", goes)


@pytest.mark.parametrize("case", [({}, 1), ({"HERE": "yes"}, 1), ({"VIKHA_GATE_JOBS": "3"}, 3)])
def test_stages_that_each_take_all_the_places_go_one_by_one_unless_told_otherwise(
    gate: Gate, case: tuple[dict[str, str], int]
) -> None:
    settings, jobs = case
    run = gate.start("server:mutation-changed", "web:mutation-changed", **settings)
    assert until_said(run, "runs, ") == f"runs, {jobs} stages at a time"


@pytest.mark.parametrize("stages", [["server:test"], ["ruff", "server:mutation-changed"], []])
def test_any_other_run_keeps_its_turn_to_its_end(gate: Gate, stages: list[str]) -> None:
    run = gate.start(*stages, EXIT="75")
    ended(run)
    assert run.wait(20) == 75
