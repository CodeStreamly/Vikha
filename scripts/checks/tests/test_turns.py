# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The queue of heavy runs: the order they came in, one at a time, and nobody held up by a run that died."""

from __future__ import annotations

import fcntl
import os
import signal
import sys
import time
from pathlib import Path

import pytest
from turn_queue import TOOL, Queue, both, until


def test_the_runs_go_one_at_a_time_in_the_order_they_came(queue: Queue) -> None:
    queue.hold()
    waiting = [queue.join(name) for name in ("one", "two", "three", "four", "five")]
    queue.release()
    codes = [run.wait(10) for run in waiting]
    assert (codes, queue.said()) == ([0] * 5, both("holder", "one", "two", "three", "four", "five"))


def test_it_waits_for_every_lower_ticket_though_the_file_is_free(queue: Queue) -> None:
    folder = queue.file.with_name("heavy.turn.d")
    folder.mkdir()
    lower = [os.open(folder / name, os.O_RDWR | os.O_CREAT) for name in ("000001", "000002")]
    fcntl.flock(lower[0], fcntl.LOCK_EX)
    fcntl.flock(lower[1], fcntl.LOCK_EX)
    run = queue.start("--what", "one", "--", "sh", "-c", 'echo "one in" >> "$0"', str(queue.log))
    until(lambda: "one, 6 of 8 places, waits" in queue.listed())
    os.close(lower[1])
    time.sleep(0.3)
    before = (run.poll(), queue.said())
    os.close(lower[0])
    assert (before, run.wait(10), queue.said()) == ((None, []), 0, ["one in"])


def test_one_that_died_while_it_waited_holds_up_nobody(queue: Queue) -> None:
    queue.hold()
    first, second, third = (queue.join(name) for name in ("one", "two", "three"))
    second.kill()
    second.wait(10)
    queue.release()
    assert (first.wait(10), third.wait(10), queue.said()) == (0, 0, both("holder", "one", "three"))


def test_one_whose_forerunner_died_still_waits_for_those_before_it(queue: Queue) -> None:
    queue.hold()
    first, second = queue.join("one"), queue.join("two")
    first.kill()
    first.wait(10)
    time.sleep(0.2)
    assert (second.poll(), queue.said()) == (None, ["holder in"])


def test_the_turn_is_free_when_its_holder_is_killed(queue: Queue) -> None:
    holder = queue.hold()
    after = queue.join("one")
    holder.kill()
    assert (after.wait(10), queue.said()[:3]) == (0, ["holder in", *both("one")])


def test_a_stop_reaches_the_command_and_frees_the_turn(queue: Queue) -> None:
    run = queue.join("one", "exec sleep 30;")
    until(lambda: queue.said() == ["one in"])
    run.send_signal(signal.SIGTERM)
    assert (run.wait(10), queue.listed()) == (128 + signal.SIGTERM, "Nobody runs by a ticket.\n")


@pytest.mark.parametrize(("words", "code"), [(["sh", "-c", "exit 7"], 7), (["no-such-program"], 127)])
def test_it_ends_with_what_the_command_ended_with(queue: Queue, words: list[str], code: int) -> None:
    assert queue.start("--", *words).wait(10) == code


def test_it_waits_for_one_that_locks_the_file_alone(queue: Queue) -> None:
    file = os.open(queue.file, os.O_RDWR | os.O_CREAT)
    fcntl.flock(file, fcntl.LOCK_EX)
    os.write(file, b"an older run since 20:00\n")
    run = queue.join("one")
    said = run.stderr.readline() if run.stderr else ""
    before = queue.said()
    os.close(file)
    assert (before, "an older run since 20:00" in said, run.wait(10), queue.said()) == ([], True, 0, both("one"))


def test_one_that_locks_the_file_alone_waits_for_it(queue: Queue) -> None:
    queue.hold()
    file = os.open(queue.file, os.O_RDWR)
    with pytest.raises(BlockingIOError):
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    os.close(file)


def test_a_run_inside_a_run_does_not_wait_for_itself(queue: Queue) -> None:
    run = queue.start("--", sys.executable, "-I", str(TOOL), "--", "echo", "inside")
    assert (run.communicate(timeout=10)[0], run.returncode) == ("inside\n", 0)


def test_the_list_says_who_runs_and_who_waits(queue: Queue) -> None:
    queue.hold()
    queue.join("one")
    lines = queue.listed().splitlines()
    share = ", 6 of 8 places"
    assert [
        (f"holder{share}, runs since" in lines[0], lines[0][:2]),
        (f"one{share}, waits since" in lines[1], lines[1][:2]),
    ] == [
        (True, "1."),
        (True, "2."),
    ]


def test_the_list_says_who_runs_by_the_file_alone(queue: Queue) -> None:
    file = os.open(queue.file, os.O_RDWR | os.O_CREAT)
    fcntl.flock(file, fcntl.LOCK_EX)
    os.write(file, b"an older run\n")
    alone = queue.listed()
    queue.start("--what", "one", "--", "true")
    until(lambda: "one, 6 of 8 places, waits since" in queue.listed())
    lines = queue.listed().splitlines()
    os.close(file)
    now = "Now, without a ticket: an older run, taken for 6 of 8 places"
    assert (alone, lines[0], lines[1][:2], len(lines)) == (f"{now}\n", now, "1.", 2)


def test_the_list_names_nobody_when_the_last_run_left_its_words_in_the_file(queue: Queue) -> None:
    queue.file.write_text("an older run since 20:00\n")
    assert queue.listed() == "Nobody runs by a ticket.\n"


def test_a_link_in_place_of_the_file_is_not_followed_and_the_command_still_runs(queue: Queue, tmp_path: Path) -> None:
    kept = tmp_path / "kept"
    kept.write_text("mine")
    queue.file.symlink_to(kept)
    out, said = queue.start("--", "echo", "ran").communicate(timeout=10)
    assert (out, "No turn is taken" in said, kept.read_text()) == ("ran\n", True, "mine")


def test_a_file_with_another_name_elsewhere_is_neither_read_nor_written(queue: Queue, tmp_path: Path) -> None:
    kept = tmp_path / "kept.txt"
    kept.write_text("a line of its own\n")
    queue.file.hardlink_to(kept)
    said = queue.start("--", "echo", "ran").communicate(timeout=10)
    assert (said[0], "not a file of its own" in said[1], kept.read_text()) == ("ran\n", True, "a line of its own\n")
