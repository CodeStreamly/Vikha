# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One queue for the checks of this machine, whoever starts them: long runs one at a time, short ones beside them.

    python3 -I scripts/checks/turns.py [--short | --places N | --first] -- <command>
    python3 -I scripts/checks/turns.py --list      (the other options: --help)

A third of the cores stays free, the rest are ALL places: LONG or fewer for a long run, SHORT for a short one. Beside a
long run that goes, or is next, go as many short ones as it leaves room for, one at least. They go as they came, but the
`--first`, a last check before something goes out, passes those that have waited less than an HOUR. A run keeps a
numbered file locked: the system lets a lock go however its holder ends. A long one locks the file itself too, as
`lockf -k` does. HEAVY_TURN names another file; what runs inside finds HEAVY_TURN_HELD and waits for nobody. A command
that ends with the CODE of `--again` goes once more, after all who wait by then. It runs on Python 3.9 and later.
"""

from __future__ import annotations

import argparse
import fcntl
import os
import re
import signal
import stat
import subprocess
import sys
import time
from functools import partial
from pathlib import Path

HELD, AGAIN, FIRST = "HEAVY_TURN_HELD", "HEAVY_TURN_AGAIN", ", goes first"
PLACE = "/tmp/claude/heavy.turn"  # noqa: S108 - where every project's runs meet; `opened` trusts no file it finds there
ALL, LONG, SHORT, HOUR = 8, 6, 2, 60
MINUTES, GRACE, LOOK = 5, 5, 0.5  # a short run's longest; seconds: to end when asked to, between two looks at the queue
SIGNALS = (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)
TICKET, SHARE = "[0-9]" * 6, re.compile(rf".*, ([1-{LONG}]) of {ALL} places")
SINCE, RUNS = re.compile(r"since (\d\d):(\d\d)$"), re.compile(r", runs since \d\d:\d\d$")
say = partial(print, file=sys.stderr, flush=True)  # for whoever waits; the command's own output stays clean


def answer(call: partial[int] | partial[None]) -> int | OSError | None:
    """What the system answers to this call, or its refusal: another has the lock, the process is gone."""
    try:
        return call()
    except OSError as error:
        return error


def opened(path: Path) -> int:
    """The file open for a lock. Any program may write there, so only a plain file of our own with no other name."""
    file = os.open(path, os.O_RDWR | os.O_NOFOLLOW | os.O_CREAT, 0o600)
    kept = os.fstat(file)
    if not stat.S_ISREG(kept.st_mode) or kept.st_uid != os.geteuid() or kept.st_nlink > 1:
        os.close(file)
        raise PermissionError(f"{path} is not a file of its own")
    return file


def holder(path: Path) -> str | None:
    """What the run that keeps this file locked says of itself, plain letters only; nothing when nobody does."""
    with os.fdopen(opened(path), encoding="utf-8", errors="replace") as file:
        if isinstance(answer(partial(fcntl.flock, file, fcntl.LOCK_SH | fcntl.LOCK_NB)), BlockingIOError):
            return re.sub(r"[^ -~]", "", file.readline(600)) or "it does not say whose"
    return None


def held(tickets: Path) -> dict[int, str]:
    """What the holder of each ticket says: who runs, who waits an HOUR, who goes FIRST, the rest, as they came."""
    there = {int(path.name): said for path in sorted(tickets.glob(TICKET)) if (said := holder(path))}
    kind = {at: (bool(RUNS.search(by)), ago(by) >= HOUR, FIRST in by, True).index(True) for at, by in there.items()}
    return {at: there[at] for at in sorted(there, key=kind.__getitem__)}


def ago(said: str) -> int:
    """How many minutes ago that began which a run says of itself: an HOUR for one that does not say."""
    since, now = SINCE.search(said), time.localtime()
    return (now.tm_hour * 60 + now.tm_min - int(since[1]) * 60 - int(since[2])) % 1440 if since else HOUR


class Run(argparse.Namespace):
    """A run: what the command line asks for, and its place in the queue, which is the files it keeps locked."""

    what: str | None = None
    minutes: int | None = None
    again: int | None = None
    is_short = is_list = is_first = False
    command: list[str]
    place: Path  # the file itself; the long runs' tickets lie in `folder` beside it, the short ones' in one inside that
    folder: Path  # (an older copy of this program does not look there, and so does not take them for long ones)
    places, about, number = LONG, "", 0
    files: tuple[int, ...] = ()

    def alone(self, long: list[str]) -> str | None:
        """What the run that has the file itself says, when it is none of these by ticket."""
        return None if any(map(RUNS.search, long)) or not self.place.exists() else holder(self.place)

    def room(self, long: list[str]) -> int:
        """How many short runs may go beside these. One that names no share (an older copy's, by the file) has LONG."""
        if not long and not self.alone(long):
            return ALL // SHORT
        share = None if self.alone(long) else SHARE.match(long[0])
        return (ALL - int(share[1] if share else LONG)) // SHORT

    def mark(self, state: str) -> None:
        """Says in its files what it does: the new line is whole before the rest of the old one is cut off."""
        line = f"{self.about}, {state} since {time.strftime('%H:%M')}\n".encode()
        for file in self.files:
            os.ftruncate(file, os.pwrite(file, line, 0))

    def stand(self, about: str) -> None:
        """Takes the next ticket, and only then lets its last turn go, so nobody slips between."""
        last, tickets = self.files, self.folder / "short" if self.is_short else self.folder
        (self.folder / "short").mkdir(mode=0o700, parents=True, exist_ok=True)
        with os.fdopen(opened(self.folder / "door")) as door:
            fcntl.flock(door, fcntl.LOCK_EX)
            there = held(tickets)
            for left in [path for path in tickets.glob(TICKET) if int(path.name) not in there]:
                left.unlink(missing_ok=True)
            self.about, self.number = about, max(there, default=0) + 1
            self.files = (opened(tickets / f"{self.number:06}"),)
            fcntl.flock(self.files[0], fcntl.LOCK_EX)
            self.mark("waits")
        for file in last:
            os.close(file)

    def lacks(self) -> str | None:
        """What it still waits for; when that is nothing, a short run has its places from this moment on."""
        with os.fdopen(opened(self.folder / "door")) as door:
            fcntl.flock(door, fcntl.LOCK_EX)
            long, short = held(self.folder), held(self.folder / "short")
            waiting = {number: said for number, said in short.items() if not RUNS.search(said)}
            line = waiting if self.is_short else long
            if before := list(line.values())[: list(line).index(self.number)]:
                return f"a turn, {len(before)} before this one. First: {before[0]}"
            if len(short) - len(waiting) + self.is_short > self.room(list(long.values())):
                return "room beside the runs that go: --list names them"
            if self.is_short:
                self.mark("runs")
        return None

    def wait(self) -> None:
        """Comes back at its turn, and says what it waits for each time that is something else."""
        told = None
        while lack := self.lacks():
            if lack != told:
                say(f"Waiting for {lack}")
            told = lack
            time.sleep(LOOK)
        if not self.is_short:
            self.files += (opened(self.place),)
            if other := holder(self.place):
                say(f"Waiting for a run that takes its turn by the file alone: {other}")
            fcntl.flock(self.files[1], fcntl.LOCK_EX)
            self.mark("runs")

    def by_turns(self, about: str) -> int:
        """Runs the command at its turn, and once more at each next one while it says that it has more to do."""
        begun, part = time.strftime("%H:%M"), 1
        while True:
            try:
                self.stand(about if part == 1 else f"{about}, part {part}, begun {begun}")
                self.wait()
            except OSError as error:
                say(f"No turn is taken: {error}")
            code = run(self.command, self.again, MINUTES * 60 if self.is_short else None)
            if code != self.again:
                return code
            part += 1

    def listed(self) -> str:
        """Who runs and who waits, one a line: a run by the file alone, the long ones, the short ones."""
        long, short = list(held(self.folder).values()), list(held(self.folder / "short").values())
        lines = [f"Now, without a ticket: {other}"] if (other := self.alone(long)) else []
        lines += [f"{at}. {said}" for at, said in enumerate(long, 1)]
        lines += [f"Short {at}. {said}" for at, said in enumerate(short, 1)]
        told = "\n".join(f"{at} ({ago(at)} min)" if SINCE.search(at) else at for at in lines)
        return told or "Nobody runs by a ticket."


def ended(child: subprocess.Popen[bytes], seconds: float | None) -> int:
    """What the command ended with. Over its time all of its session is ended; a sandbox lets no `ps` name them."""
    try:
        return child.wait(seconds)
    except subprocess.TimeoutExpired as error:
        for number, grace in ((signal.SIGTERM, GRACE), (signal.SIGKILL, LOOK), (signal.SIGKILL, LOOK)):
            there = [int(path.name) for path in Path("/proc").glob("[1-9]*")] or range(1, 100_000)
            for process in [one for one in there if answer(partial(os.getsid, one)) == child.pid]:
                answer(partial(os.kill, process, number))
            time.sleep(grace)
        say(f"Ended after {error.timeout / 60:g} minutes: ask for a long run, python3 -I {sys.argv[0]} -- <command>")
        return 124


def run(command: list[str], again: int | None, seconds: float | None) -> int:
    """What the command ended with. A signal sent here reaches it at any time; with so many seconds, all it started."""
    child: list[subprocess.Popen[bytes]] = []
    got: list[int] = []

    def hand_on(number: int, _: object) -> None:
        got.append(number)
        for begun in child:
            answer(partial(os.kill, -begun.pid if seconds else begun.pid, number))

    for number in SIGNALS:
        signal.signal(number, hand_on)
    env = {**os.environ, HELD: "1", AGAIN: "" if again is None else str(again)}
    try:
        child.append(subprocess.Popen(command, env=env, start_new_session=bool(seconds)))  # noqa: S603 - what is asked
        for early in got[:]:
            hand_on(early, None)
        code = ended(child[0], seconds)
    except OSError as error:
        say(f"turns.py: {command[0]}: {error.strerror}")
        return 127
    for number in SIGNALS:  # while it waits for another turn a signal ends it, and the system lets its locks go
        signal.signal(number, signal.SIG_DFL)
    if got and code == again:  # it was stopped, and ended as if it only let its turn go
        return 128 + got[0]
    return code if code >= 0 else 128 - code


def main(words: list[str]) -> int:
    parser = argparse.ArgumentParser(description="One queue for the checks of this machine.")
    parser.add_argument("--short", action="store_true", dest="is_short", help="some test files, a type check, a linter")
    parser.add_argument("--places", type=int, choices=range(1, LONG + 1), help="5: a whole set of tests, a browser")
    parser.add_argument("--first", action="store_true", dest="is_first", help="the last check before it goes out")
    parser.add_argument("--what", help="what runs, for those who wait")
    parser.add_argument("--minutes", type=int, help="how long it is expected to take")
    parser.add_argument("--again", type=int, metavar="CODE", help="the command has more to do when it ends with CODE")
    parser.add_argument("--list", action="store_true", dest="is_list", help="who runs and who waits")
    parser.add_argument("command", nargs="*")
    asked = parser.parse_args(words, Run())
    asked.place = Path(os.environ.get("HEAVY_TURN") or PLACE)
    asked.folder = asked.place.with_name(f"{asked.place.name}.d")
    if asked.is_list:
        print(asked.listed())
        return 0
    if not asked.command:
        parser.error("no command is named")
    signal.signal(signal.SIGINT, signal.SIG_DFL)  # Ctrl-C ends one that waits, with no traceback
    if os.environ.get(HELD):
        return run(asked.command, None, None)
    here = Path(str(Path.cwd()).split("/.claude/worktrees/", maxsplit=1)[0])  # a worktree's own project
    project = next((one.name for one in (here, *here.parents) if (one / ".git").exists()), here.name)
    what = re.sub(r"[^ -~]+", " ", asked.what or " ".join([Path(asked.command[0]).name, *asked.command[1:3]]))[:80]
    about = f"{project}: {what}, {SHORT if asked.is_short else asked.places} of {ALL} places" + FIRST * asked.is_first
    return asked.by_turns(about + (f", about {asked.minutes} min" if asked.minutes else ""))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
