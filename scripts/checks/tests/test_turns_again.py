# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A long run that lets its turn go between its pieces: who waited goes first, and it goes on from there."""

from __future__ import annotations

import fcntl
import os
import re
import signal
import subprocess
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from turn_queue import TOOL, Queue, both, until

# One piece each time it is started: it says which, waits to be let on, and after the last one ends with 5.
PIECES = """n=$(($(cat "$1" 2> /dev/null || echo 0) + 1)); echo "${n}" > "$1"; echo "long ${n}" >> "$0"
while [ ! -e "$1.go${n}" ]; do sleep 0.02; done
if [ "${n}" -eq "$2" ]; then exit 5; fi; exit "${HEAVY_TURN_AGAIN:-9}"
"""


class Long:
    """A run of several pieces in this queue that has its first turn."""

    def __init__(self, queue: Queue, pieces: int) -> None:
        self.count = queue.file.with_name("count")
        words = ["--what", "long", "--again", "75", "--", "sh", "-c", PIECES]
        self.run = queue.start(*words, str(queue.log), str(self.count), str(pieces))
        until(lambda: queue.said() == ["long 1"])

    def let_on(self, *pieces: int) -> None:
        """Lets it end these pieces when it comes to them."""
        for piece in pieces:
            self.count.with_name(f"count.go{piece}").touch()


def behind_one(queue: Queue) -> Long:
    """A run of two pieces that waits for its second turn, while the run «one» has the machine until `release`."""
    long = Long(queue, 2)
    queue.held("one")
    long.let_on(1)
    until(lambda: "one in" in queue.said() and "part 2" in queue.listed())
    return long


def test_whoever_waited_goes_first_in_the_order_they_came_and_the_long_run_goes_on_after_them(queue: Queue) -> None:
    long = Long(queue, 3)
    queue.join("one")
    queue.join("two")
    long.let_on(1)
    until(lambda: queue.said()[-1] == "long 2")
    queue.join("three")
    long.let_on(2, 3)
    assert (long.run.wait(10), queue.said()) == (5, ["long 1", *both("one", "two"), "long 2", *both("three"), "long 3"])


def test_one_that_comes_after_the_long_run_took_its_new_place_goes_after_it(queue: Queue) -> None:
    long = behind_one(queue)
    late = queue.join("late")
    long.let_on(2)
    queue.release()
    assert (late.wait(10), queue.said()) == (0, ["long 1", *both("one"), "long 2", *both("late")])


def test_the_list_names_the_long_run_while_it_waits_and_since_when_it_has_been_at_it(queue: Queue) -> None:
    behind_one(queue)
    first, second = (line.split(": ", 1)[1] for line in queue.listed().splitlines())
    clock = r"\d\d:\d\d"
    assert re.fullmatch(rf"one, 6 of 8 places, runs since {clock} \([01] min\)", first)
    assert re.fullmatch(rf"long, 6 of 8 places, part 2, begun {clock}, waits since {clock} \([01] min\)", second)


def test_a_long_run_stopped_while_it_waits_for_its_next_turn_leaves_the_queue(queue: Queue) -> None:
    long = behind_one(queue)
    long.run.send_signal(signal.SIGTERM)
    assert (long.run.wait(10), queue.standing(), queue.said()) == (-signal.SIGTERM, 1, ["long 1", "one in"])


def test_a_stop_during_a_piece_is_not_answered_with_another_one(queue: Queue) -> None:
    script = 'trap "exit 75" TERM; echo in >> "$0"; while :; do sleep 0.02; done'
    run = queue.start("--again", "75", "--", "sh", "-c", script, str(queue.log))
    until(lambda: queue.said() == ["in"])
    run.send_signal(signal.SIGTERM)
    assert (run.wait(10), queue.said()) == (128 + signal.SIGTERM, ["in"])


@pytest.mark.parametrize("inside", [False, True])
def test_only_a_run_that_has_its_own_turn_by_pieces_is_told_it_may_ask_for_another(queue: Queue, inside: bool) -> None:
    told = ["sh", "-c", 'echo "told ${HEAVY_TURN_AGAIN:-nothing}"; exit 75']
    queue.env["HEAVY_TURN_AGAIN"] = "75"
    if inside:
        queue.env["HEAVY_TURN_HELD"] = "1"
    run = queue.start(*(["--again", "75"] if inside else []), "--", *told)
    assert (run.communicate(timeout=10)[0], run.returncode) == ("told nothing\n", 75)


def test_a_run_by_pieces_ends_also_where_no_turn_can_be_taken(queue: Queue, tmp_path: Path) -> None:
    queue.file.symlink_to(tmp_path / "kept")
    long = Long(queue, 3)
    long.let_on(1, 2, 3)
    said = long.run.communicate(timeout=10)[1]
    assert (long.run.returncode, queue.said(), "No turn is taken" in said) == (5, ["long 1", "long 2", "long 3"], True)


@pytest.mark.parametrize("by_ticket", [True, False])
def test_ac4_the_list_says_how_long_each_run_has_been_going(queue: Queue, by_ticket: bool) -> None:
    place = queue.file.with_name("heavy.turn.d") / "000001" if by_ticket else queue.file
    place.parent.mkdir(exist_ok=True)
    since = (datetime.now().astimezone() - timedelta(minutes=25)).strftime("%H:%M")
    file = os.open(place, os.O_RDWR | os.O_CREAT, 0o600)
    fcntl.flock(file, fcntl.LOCK_EX)
    os.write(file, f"site: a sweep, runs since {since}\n".encode())
    said = queue.listed()
    os.close(file)
    at = "1." if by_ticket else "Now, without a ticket:"
    share = "taken for 6 of 8 places"
    assert said in {f"{at} site: a sweep, runs since {since} ({minutes} min), {share}\n" for minutes in (25, 26)}


def test_the_program_runs_on_the_python_that_comes_with_macos(queue: Queue) -> None:
    command = ["/usr/bin/python3", "-I", "-S", str(TOOL), "--", "echo", "ran"]
    assert subprocess.run(command, env=queue.env, capture_output=True, check=True).stdout == b"ran\n"
