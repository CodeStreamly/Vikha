# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The mutants of a change tried piece by piece, so that the run can let others have the machine between two pieces.

A piece is one run of Stryker on a few source files with a few of the tests: first the tests the change itself adds or
edits, which catch most, then the others, the nearest to the source first, and only on the mutants still open. So what
lets a mutant live is judged by every test of the package, as in one long run, and nothing finished is done twice: each
piece goes into a book (`mutation_book.py`) as it ends, also for a run that was stopped or went red.

A run started at a turn of its own (`turns.py --again`) ends with the code HEAVY_TURN_AGAIN names after the first piece
that ends past a minute, if there is more to do and another long run waits in the queue by a ticket: that one goes next,
and this is started again at its next turn. While none waits it goes on in the same turn, with larger pieces; short runs
have their places beside it.
"""

from __future__ import annotations

import os
import time
from collections import Counter
from pathlib import Path
from typing import NamedTuple

from mutation_book import kept_in, noted, opened, place, save, settled_by, still_open, timed
from mutation_tests import Suite, WholeSuite, digest
from stryker_run import FAILED, Mutant, Ran, Report, in_scope, named, ran, unreported
from turns import PLACE, RUNS, held

AGAIN = "HEAVY_TURN_AGAIN"
ROUND = 60  # seconds of a round after which the next end of a piece is its stopping place
# What a piece may take once it has started, in seconds, by the slower of the server's long runs of 1 January 2027: its
# first run took 1,311 s for 521 test files, and the 167 mutants the tests run 5.7 s each, which is 1.1 s for a changed
# line. An hour later it was 763 s and 3.1 s.
PIECE, TESTS = 500, 100
PER_TEST, PER_MUTANT, PER_LINE = 2.5, 6, 1.2
# So many times as much goes into a piece while no long run waits. Each piece runs its tests once before any mutant and
# tries again what is still open, so fewer cost less; but who comes meanwhile waits for its end, and a stop loses it.
ALONE = 3
# Stryker gives a mutant half again the tests' own time, five seconds and what the first run took beside them. That last
# part is minutes in a long run and next to nothing in a piece, or in a whole run of the page, which starts only the
# tests that reach its files; and a busy machine's delay must not read as a catch.
PATIENCE = ["--timeoutMS", "60000"]


class Work(NamedTuple):
    """What a run is asked for: the config, its `--mutate` entries by source file, the package's tests, those of them
    the change touches, and whether it is a part of all that changed."""

    config: Path
    mutate: dict[str, list[str]]
    tests: Suite
    changed: list[str]
    is_part: bool


class Piece(NamedTuple):
    """Source files, what of them to mutate, and the test files to try; no test files: every one of the package."""

    files: list[str]
    mutate: list[str]
    tests: list[str]


def exactly(file: str, mutant: Mutant) -> str:
    """Stryker's `--mutate` entry of one mutant; there a column counts from 0, in its report from 1."""
    start, end = mutant["location"]["start"], mutant["location"]["end"]
    return f"{file}:{start['line']}:{start['column'] - 1}-{end['line']}:{end['column'] - 1}"


def length(entry: str) -> int:
    """How many lines a `--mutate` entry of a file takes."""
    file, _, span = entry.partition(":")
    first, _, last = span.partition("-")
    return int(last) - int(first) + 1 if last else len(Path(file).read_bytes().splitlines())


def spanned(entry: str) -> str:
    """An entry with its lines written out: a new file is named whole, and once committed by its lines."""
    return entry if ":" in entry else f"{entry}:1-{length(entry)}"


class Pace:
    """When a run that may go on at another turn lets this one go: after a piece, once its round is long enough and
    another long run waits."""

    def __init__(self) -> None:
        self.code = int(os.environ.get(AGAIN) or 0)
        self.began, self.pieces, self.is_cut = time.monotonic(), 0, False

    def is_over(self) -> bool:
        """Whether whoever waits goes next; never before a piece is done, so that each round comes nearer the end."""
        return self.pieces > 0 and time.monotonic() - self.began >= ROUND and self.is_awaited()

    def is_awaited(self) -> bool:
        """Whether another long run stands in the queue and waits for this turn, which can be given to it."""
        tickets = Path(f"{os.environ.get('HEAVY_TURN') or PLACE}.d")
        return self.code > 0 and any(not RUNS.search(said) for said in held(tickets).values())


class Pieces:
    """The run of one config, from what its book keeps to its verdict."""

    def __init__(self, work: Work) -> None:
        self.work = work
        self.path = Path(f"reports/mutation/pieces-{work.config.stem}.json")
        self.took = Path(f"reports/mutation/took-{work.config.stem}.txt")
        config = work.config.read_bytes()
        keys = {
            file: digest(config, Path(file).read_bytes(), *(spanned(entry).encode() for entry in entries))
            for file, entries in work.mutate.items()
        }
        before = kept_in(self.path)
        self.others = {file: of for file, of in before.items() if work.is_part and file not in keys}
        self.book = opened(before, keys, work.tests.digests)
        self.near = work.tests.nearest(list(work.mutate))  # one order for all the files, so they stay together

    def untried(self, file: str) -> set[str]:
        """The tests not tried yet on what is open in this file."""
        return self.work.tests.digests.keys() - self.book[file]["tried"].keys()

    def is_open(self, file: str) -> bool:
        """Whether there is more to try on this file."""
        kept = self.book[file]
        if kept["found"] is None:
            return "unrun" not in kept
        return bool(still_open(kept) and self.untried(file))

    def weight(self, file: str) -> float:
        """About how many seconds the mutants to try in this file take; one met only as its file loads is not run."""
        if self.book[file]["found"] is None:
            return sum(PER_LINE * length(entry) for entry in self.work.mutate[file])
        return sum(PER_MUTANT for one in still_open(self.book[file]) if one["mutant"]["status"] != "Ignored")

    def beside(self, first: str, tests: list[str]) -> list[str]:
        """The open files these tests have something new for, this one first and then by how much: files as known as it
        is. A test tried again on a file costs less than a piece of its own for the rest would."""
        known = self.book[first]["found"] is None
        new = {
            file: len(self.untried(file).intersection(tests))
            for file in self.book
            if file != first and self.is_open(file) and (self.book[file]["found"] is None) == known
        }
        return [first, *(file for file in sorted(new, key=new.__getitem__, reverse=True) if new[file])]

    def entries(self, file: str) -> list[str]:
        """What of this file to mutate: its changed lines, or once they are known each mutant still open."""
        if self.book[file]["found"] is None:
            return self.work.mutate[file]
        return sorted({exactly(file, one["mutant"]) for one in still_open(self.book[file])})

    def next(self, times: int) -> Piece | None:
        """The piece to run now, so many times the usual size, for the files the fewest tests were tried on: the
        change's own tests, then the nearest, then the rest. Nothing when all is settled or tried with every test."""
        waiting = [(-len(self.untried(file)), at, file) for at, file in enumerate(self.book) if self.is_open(file)]
        if not waiting:
            return None
        first = min(waiting)[2]
        left = self.untried(first)
        own = [test for test in self.work.changed if test in left]
        near = [test for test in self.near if test in left]
        tests = (own or [*near, *sorted(left.difference(near))])[: TESTS * times]
        room = PIECE * times - PER_TEST * len(tests)
        files: list[str] = []
        for file in self.beside(first, tests):
            if not files or self.weight(file) <= room:
                files.append(file)
                room -= self.weight(file)
        return Piece(files, [entry for file in files for entry in self.entries(file)], tests)

    def run(self, piece: Piece) -> list[str]:
        """Runs a piece and keeps what it found; what is wrong when it cannot be relied on, and then nothing is kept."""
        config, digests = self.work.config, self.work.tests.digests
        begun = sum(
            length(one) for file in piece.files if not self.book[file]["tried"] for one in self.work.mutate[file]
        )
        since = time.monotonic()
        named_ones = [] if isinstance(self.work.tests, WholeSuite) else piece.tests
        done = ran(config, piece.mutate, [*PATIENCE, *(["--testFiles", ",".join(named_ones)] if named_ones else [])])
        if done.report is None and done.code:
            return unreported(config.name, done)
        tried = {test: digests[test] for test in piece.tests or digests}
        lost = [line for file in piece.files for line in self.keep(file, done, tried)]
        if not lost:
            save(self.path, self.others | self.book)
            timed(self.took, begun, time.monotonic() - since)
            self.say(piece)
        return lost

    def keep(self, file: str, done: Ran, tried: dict[str, str]) -> list[str]:
        """Puts into the book what a piece found of this file; each open mutant it was given and never came back."""
        kept = self.book[file]
        is_last = not self.untried(file)
        kept["tried"] |= tried
        report: Report = done.report or {"files": {}}
        mutants = [
            one
            for one in report["files"].get(file, {"mutants": []})["mutants"]
            if in_scope(file, one["location"]["start"]["line"], self.work.mutate[file])
        ]
        if kept["found"] is None:
            if done.report or not done.made:
                kept["found"] = [{"mutant": noted(one), "by": settled_by(one, report, tried)} for one in mutants]
            elif is_last:
                kept["unrun"] = done.made
            return []
        if done.report is None and done.made:  # no test of this piece comes to these files
            return []
        back = {place(one): one for one in mutants}
        lost = [one["mutant"] for one in still_open(kept) if place(one["mutant"]) not in back]
        for one in still_open(kept):
            now = back.get(place(one["mutant"]), one["mutant"])
            one["by"] = settled_by(now, report, tried)
            one["mutant"] = noted(now, one["mutant"]["status"])
        return [f"{named(file, one)}: Stryker was given it again and did not say what became of it" for one in lost]

    def say(self, piece: Piece) -> None:
        """One line on a piece that ended."""
        left = sum(len(still_open(self.book[file])) for file in piece.files)
        tests = f"{len(piece.tests)} test files" if piece.tests else "every test file"
        print(
            f"{self.work.config.name}: a piece of {len(piece.files)} files with {tests}: {left} mutants open",
            flush=True,
        )

    def verdict(self) -> list[str]:
        """Each mutant on the changed lines that no test caught, and each file whose mutants no test runs."""
        every = [(file, one["mutant"]) for file, kept in self.book.items() for one in kept["found"] or []]
        count = Counter(mutant["status"] for _, mutant in every)
        said = (
            ", ".join(f"{number} {status}" for status, number in sorted(count.items()))
            or "no mutant in what is mutated"
        )
        print(f"{self.work.config.name}: on the changed lines {said}")
        unrun = [
            f"{file}: no test runs its {kept['unrun']} mutants" for file, kept in self.book.items() if "unrun" in kept
        ]
        return unrun + [named(file, mutant) for file, mutant in every if mutant["status"] in FAILED]


def in_pieces(work: Work, pace: Pace) -> list[str] | None:
    """What fails on the lines of this work, run piece by piece; nothing at all when it lets its turn go before."""
    pieces = Pieces(work)
    while piece := pieces.next(1 if pace.is_awaited() else ALONE):
        if pace.is_over():
            return None
        if wrong := pieces.run(piece):
            pace.is_cut = True
            return wrong
        pace.pieces += 1
    return pieces.verdict()
