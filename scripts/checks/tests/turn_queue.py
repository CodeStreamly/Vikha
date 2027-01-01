# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the queue of heavy runs share: a queue of the test's own, and the runs started in it."""

from __future__ import annotations

import fcntl
import os
import select
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path

TOOL = Path(__file__).resolve().parents[1] / "turns.py"


def until(is_so: Callable[[], bool]) -> None:
    """Waits for it to become so, ten seconds at most."""
    end = time.monotonic() + 10
    while not is_so():
        if time.monotonic() > end:
            raise TimeoutError("it did not become so")
        time.sleep(0.01)


def told(run: subprocess.Popen[str]) -> str:
    """The first line this run says to whoever waits for it, ten seconds at most."""
    said = run.stderr
    assert said is not None
    until(lambda: select.select([said], [], [], 0)[0] == [said])
    return said.readline()


def end_all(runs: list[subprocess.Popen[str]]) -> None:
    """Stops these runs, each started as a group of its own, with all they started: what a stopped run leaves would go
    on and hold its output open. Each group is stopped twice: what a run was just starting can miss the first."""
    for run in runs:
        for _ in range(2):
            # the shell's own kill: a group that is already gone is no error here
            subprocess.run(["/bin/sh", "-c", 'kill -KILL -- "-$0"', str(run.pid)], check=False, capture_output=True)
            run.wait(10)
        run.communicate()


def both(*names: str) -> list[str]:
    """What the log says when these ran one after another."""
    return [f"{name} {side}" for name in names for side in ("in", "out")]


def kept(path: Path, says: bytes) -> int:
    """A file that some other run keeps locked until it is closed, with what that run says of itself."""
    path.parent.mkdir(parents=True, exist_ok=True)
    file = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
    fcntl.flock(file, fcntl.LOCK_EX)
    os.write(file, says)
    return file


class Queue:
    """A queue of the test's own, and the runs started in it."""

    def __init__(self, folder: Path) -> None:
        self.tool = TOOL
        self.file = folder / "heavy.turn"
        self.log = folder / "log"
        self.go = folder / "go"
        self.runs: list[subprocess.Popen[str]] = []
        kept = {name: value for name, value in os.environ.items() if not name.startswith("HEAVY_TURN")}
        self.env = {**kept, "HEAVY_TURN": str(self.file)}

    def start(self, *words: str) -> subprocess.Popen[str]:
        """Starts the tool with these words."""
        command = [sys.executable, "-I", str(self.tool), *words]
        out = subprocess.PIPE
        run = subprocess.Popen(command, env=self.env, text=True, stdout=out, stderr=out, start_new_session=True)
        self.runs.append(run)
        return run

    def standing(self) -> int:
        """How many runs the tool lists."""
        return self.listed().count(": ")

    def join(self, name: str, script: str = "", *options: str) -> subprocess.Popen[str]:
        """Starts a run that logs when it begins and ends, and comes back once it stands in the queue."""
        before = self.standing()
        said = f'echo "{name} in" >> "$0"; {script} echo "{name} out" >> "$0"'
        run = self.start(*options, "--what", name, "--", "sh", "-c", said, str(self.log))
        until(lambda: self.standing() == before + 1)
        return run

    def held(self, name: str, *options: str) -> subprocess.Popen[str]:
        """A run that, once it has the turn, keeps it until `release`."""
        return self.join(name, f'until [ -e "{self.go}" ] || [ -e "{self.go}.{name}" ]; do sleep 0.02; done;', *options)

    def short(self, *names: str) -> list[subprocess.Popen[str]]:
        """Short runs that go at once, each until `release`; comes back when all of them go."""
        runs = [self.held(name, "--short") for name in names]
        until(lambda: all(f"{name} in" in self.said() for name in names))
        return runs

    def waiting(self, name: str, *options: str) -> subprocess.Popen[str]:
        """A run that has looked and found no place for it: it says so itself. It keeps its place until `release`."""
        run = self.held(name, *options)
        assert told(run).startswith("Waiting for ")
        return run

    def hold(self) -> subprocess.Popen[str]:
        """A run that has the turn until `release`."""
        run = self.held("holder")
        until(lambda: "holder in" in self.said())
        return run

    def release(self, *names: str) -> None:
        """Lets the runs of these names end; with none, every one."""
        for name in names:
            self.go.with_name(f"go.{name}").touch()
        if not names:
            self.go.touch()

    def went(self, name: str) -> bool:
        """Whether the run of this name has begun."""
        return f"{name} in" in self.said()

    def hasten(self, seconds: float) -> None:
        """Gives a short run this long in place of its minutes, in a copy of the tool of this test's own."""
        whole = TOOL.read_text()
        numbers = "\nMINUTES, GRACE, LOOK = 5, 5, 0.5 "
        assert whole.count(numbers) == 1
        self.tool = self.file.with_name("turns.py")
        self.tool.write_text(whole.replace(numbers, f"\nMINUTES, GRACE, LOOK = {seconds} / 60, 1, 0.5 "))

    def listed(self) -> str:
        """What the tool says of the queue."""
        command = [sys.executable, "-I", str(TOOL), "--list"]
        return subprocess.run(command, env=self.env, text=True, capture_output=True, check=True).stdout

    def said(self) -> list[str]:
        """The log's lines."""
        return self.log.read_text().splitlines() if self.log.exists() else []

    def end(self) -> None:
        """Lets the holder go and stops what still runs."""
        self.release()
        end_all(self.runs)
