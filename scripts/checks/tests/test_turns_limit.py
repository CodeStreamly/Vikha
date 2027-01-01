# SPDX-FileCopyrightText: 2027 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A short run that is a long one is ended with all it started, and the places of the machine are counted under one lock,
also when many ask at the same moment (VH-931)."""

from __future__ import annotations

import os
import signal
import subprocess
import threading
import time
from pathlib import Path

import pytest
from turn_queue import Queue, until
from turns import Run

# A run with two more beside it: one in a group of its own, as `timeout` makes, and one that does not listen when it is
# asked to end. Each writes its number into a file of its own, and is gone after half a minute whoever fails to end it.
FAMILY = """set -m; sleep 30 & echo "$!" > "$1/group"; set +m
sh -c 'trap "" TERM; echo "$$" > "$0/deaf"; for _ in $(seq 300); do sleep 0.1; done' "$1" &
echo "$$" > "$1/leader"; wait
"""


def living(folder: Path) -> list[str]:
    """Those of the family that live now."""
    ask = 'for file in "$0"/*; do if kill -0 "$(cat "${file}")"; then basename "${file}"; fi; done'
    return subprocess.run(
        ["/bin/sh", "-c", ask, str(folder)], capture_output=True, text=True, check=True
    ).stdout.split()


def test_ac4_a_short_run_over_its_time_is_ended_with_all_it_started_and_the_next_starts(
    queue: Queue, tmp_path: Path
) -> None:
    family = tmp_path / "family"
    family.mkdir()
    queue.hold()
    queue.hasten(6)
    first = queue.start("--short", "--", "sh", "-c", FAMILY, "sh", str(family))
    until(lambda: {path.name for path in family.iterdir()} == {"deaf", "group", "leader"})
    queue.waiting("next", "--short")
    code = first.wait(30)
    until(lambda: queue.went("next"))
    assert (code, living(family)) == (124, [])


def test_ac4_it_is_told_in_one_line_that_it_was_a_long_run_and_how_to_ask_for_it(queue: Queue) -> None:
    queue.hasten(0.2)
    run = queue.start("--short", "--", "sleep", "30")
    out, said = run.communicate(timeout=20)
    assert (run.returncode, out, said.count("\n"), "long run" in said) == (124, "", 1, True)
    assert f"python3 -I {queue.tool} -- " in said


def test_ac4_the_time_it_waits_does_not_count(queue: Queue) -> None:
    queue.hold()
    queue.short("one")
    queue.hasten(3)
    late = queue.waiting("late", "--short")
    asked = time.monotonic()
    until(lambda: time.monotonic() - asked > 3)
    queue.release("one")
    until(lambda: queue.went("late"))
    queue.release("late")
    assert late.wait(20) == 0


def test_ac4_a_long_run_has_no_such_limit(queue: Queue) -> None:
    queue.hasten(0.1)
    assert queue.start("--", "sleep", "1").wait(20) == 0


def test_a_stop_reaches_all_of_a_short_run(queue: Queue) -> None:
    run = queue.join("one", "sleep 30;", "--short")
    until(lambda: queue.went("one"))
    run.send_signal(signal.SIGTERM)
    run.communicate(timeout=10)
    assert (run.returncode, queue.listed()) == (128 + signal.SIGTERM, "Nobody runs by a ticket.\n")


class Crowd:
    """Runs that ask for their places at the same moment, each from a thread of its own."""

    def __init__(self, file: Path, kinds: list[bool]) -> None:
        folder = file.with_name(f"{file.name}.d")
        self.runs = [Run(is_short=is_short, place=file, folder=folder) for is_short in kinds]
        self.start = threading.Barrier(len(kinds))
        self.went: list[bool] = []

    def ask(self, run: Run) -> None:
        """Takes a ticket and looks once whether this run may go."""
        self.start.wait(20)
        run.stand("app: a run, 6 of 8 places")
        if not run.lacks():
            self.went.append(run.is_short)

    def asked(self) -> list[bool]:
        """Whether each run that may go is a short one, after all have asked and let their places go."""
        threads = [threading.Thread(target=self.ask, args=(run,), daemon=True) for run in self.runs]
        for thread in threads:
            thread.start()
        until(lambda: not any(thread.is_alive() for thread in threads))
        for file in [file for run in self.runs for file in run.files]:
            os.close(file)
        return self.went


@pytest.mark.parametrize("others", [0, 1])
def test_ac2_those_that_ask_at_the_same_moment_never_get_more_than_there_is(tmp_path: Path, others: int) -> None:
    rounds = [Crowd(tmp_path / "heavy.turn", [True] * 6 + [False] * others).asked() for _ in range(60)]
    over = [went for went in rounds if went.count(True) > (1 if False in went else 4)]
    assert (over, all(rounds)) == ([], True)
