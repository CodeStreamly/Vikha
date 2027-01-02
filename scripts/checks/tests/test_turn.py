# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One heavy run of the gate at a time on this machine, by a ticket of the queue's program or, where it cannot run, by
the queue's file alone; the turn is free again however its holder ends."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from gate_starts import GOES, Gate, ended, said, until_said


@pytest.fixture(name="gate", params=[True, False], ids=["by ticket", "by the file alone"])
def gate_with_or_without_the_program(request: pytest.FixtureRequest, tmp_path: Path) -> Iterator[Gate]:
    """The gate on a machine that has the queue's program, and on one that has not."""
    has_program: bool = request.param
    made = Gate(tmp_path, has_program)
    yield made
    made.end()


@pytest.fixture(name="alone")
def gate_without_the_program(tmp_path: Path) -> Iterator[Gate]:
    """The gate on a machine without the queue's program."""
    made = Gate(tmp_path, has_program=False)
    yield made
    made.end()


def test_the_turn_of_a_run_that_was_killed_is_free(gate: Gate) -> None:
    first = gate.going()
    second = gate.waiting("image")
    first.kill()
    assert until_said(second, GOES) == GOES


@pytest.mark.parametrize(
    ("stages", "settings"),
    [(["ruff"], {}), (["server:lint", "web:test"], {}), (["--list"], {}), ([], {"VIKHA_TURN_TAKEN": "before"})],
)
def test_a_light_run_and_one_started_by_the_run_that_has_the_turn_wait_for_nobody(
    gate: Gate, stages: list[str], settings: dict[str, str]
) -> None:
    gate.going()
    assert said(gate.start(*stages, **settings)) == GOES


def test_ac5_a_check_started_inside_a_turn_taken_by_another_command_does_not_wait_for_itself(gate: Gate) -> None:
    """AC5 of VH-904."""
    gate.going()
    assert said(gate.start("server:test", HEAVY_TURN_HELD="1")) == GOES


@pytest.mark.parametrize(
    "stages", [["--full"], ["--mutation"], ["--node"], ["ruff", "server:mutation-changed"], ["from-stable"]]
)
def test_a_run_with_a_heavy_stage_waits(gate: Gate, stages: list[str]) -> None:
    first = gate.going()
    heavy = gate.waiting(*stages)
    ended(first)
    assert until_said(heavy, GOES) == GOES


@pytest.mark.parametrize(
    ("settings", "stages"),
    [
        ({"HERE": "yes"}, 2),
        ({"HERE": "yes", "HEAVY_TURN_HELD": "1"}, 2),
        ({"HERE": "no"}, 4),
        ({"HERE": "yes", "VIKHA_GATE_JOBS": "6"}, 6),
    ],
)
def test_fewer_stages_go_at_a_time_while_somebody_works_here(gate: Gate, settings: dict[str, str], stages: int) -> None:
    assert until_said(gate.start(**settings), "runs, ") == f"runs, {stages} stages at a time"


@pytest.mark.parametrize("stages", [["ruff"], ["server:test"]], ids=["light", "heavy"])
def test_a_run_goes_at_full_speed_and_not_behind_the_other_programs(
    gate: Gate, tmp_path: Path, stages: list[str]
) -> None:
    slower = tmp_path / "slower"
    slower.mkdir()
    for name in ("taskpolicy", "nice"):
        (slower / name).write_text('#!/bin/bash\necho slowed\nshift 2\nexec "$@"\n', encoding="utf-8")
        (slower / name).chmod(0o755)
    run = gate.start(*stages, PATH=f"{slower}:{gate.env['PATH']}")
    told, _ = run.communicate("\n", timeout=20)
    assert [line for line in told.splitlines() if line in {"slowed", GOES}] == [GOES]


WORKERS = ("PYTEST_XDIST_AUTO_NUM_WORKERS", "VIKHA_TEST_WORKERS", "VITEST_MAX_WORKERS")


@pytest.mark.parametrize(
    ("asked", "workers"),
    [
        ([], ["5", "5", "5"]),
        (["ruff"], ["5", "5", "5"]),
        (["VITEST_MAX_WORKERS=2", "server:test"], ["5", "5", "2"]),
        (["server:mutation-changed"], []),
        (["server:test", "server:mutation-changed"], []),
        (["--mutation"], []),
    ],
)
def test_a_set_of_tests_starts_no_more_workers_than_its_places_in_the_queue(
    alone: Gate, asked: list[str], workers: list[str]
) -> None:
    for name in WORKERS:
        alone.env.pop(name, None)
    settings = dict(word.split("=") for word in asked if "=" in word)
    stages = [word for word in asked if "=" not in word]
    run = alone.start(*stages, TOLD="|".join(WORKERS), **settings)
    told, _ = run.communicate("\n", timeout=20)
    said_so = [line.split("=") for line in told.splitlines() if line.startswith(WORKERS)]
    assert said_so == [list(pair) for pair in zip(WORKERS[: len(workers)], workers, strict=True)]


def test_a_light_lane_of_before_is_no_way_past_the_queue(gate: Gate) -> None:
    first = gate.going()
    heavy = gate.start("image", VIKHA_TURN=str(gate.queue.with_name("light-a.turn")))
    until_said(heavy, "aiting for ")
    ended(first)
    assert until_said(heavy, GOES) == GOES


def test_the_exit_of_the_run_is_its_own(gate: Gate) -> None:
    run = gate.start()
    ended(run)
    assert run.wait(20) == 3


def test_a_queue_that_cannot_be_written_stops_no_run(gate: Gate) -> None:
    run = gate.start(VIKHA_TURN="/dev/null/heavy.turn")
    assert ("/dev/null" in until_said(run, "No turn is taken: "), said(run)) == (True, GOES)


@pytest.mark.parametrize("link", ["symbolic", "hard"])
def test_a_queue_that_is_another_file_under_its_name_is_neither_read_nor_written(
    gate: Gate, tmp_path: Path, link: str
) -> None:
    kept = tmp_path / "kept.txt"
    kept.write_text("a line of its own\n", encoding="utf-8")
    gate.queue.parent.mkdir()
    if link == "symbolic":
        gate.queue.symlink_to(kept)
    else:
        gate.queue.hardlink_to(kept)
    run = gate.start()
    until_said(run, "No turn is taken")
    assert (said(run), kept.read_text(encoding="utf-8")) == (GOES, "a line of its own\n")


def test_ac4_where_the_program_is_not_the_run_says_so_and_waits_by_the_file(alone: Gate) -> None:
    """AC4 of VH-904."""
    alone.going()
    second = alone.start("server:test")
    told = [said(second), said(second)]
    assert (told[0], told[1].startswith(f"Another heavy run goes on this machine ({alone.folder}/run.sh since ")) == (
        "No ticket is taken: the queue's program (turns.py) cannot run here. This run waits by the file alone.",
        True,
    )


def test_whose_turn_it_is_is_told_as_one_short_plain_line(alone: Gate) -> None:
    alone.going()
    alone.queue.write_text("a\x1b[2Jb" + "c" * 900 + "\nmore\n", encoding="utf-8")
    told = until_said(alone.start("image"), "Another heavy run")
    assert told == f"Another heavy run goes on this machine (a[2Jb{'c' * 594}); waiting for its end..."
