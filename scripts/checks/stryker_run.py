# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One run of Stryker, as the mutation checks start it: its config, what it says, and the report it leaves."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path
from typing import NamedTuple, NotRequired, TypedDict

from parsing import firsts
from pydantic import ConfigDict, TypeAdapter, with_config
from turns import LONG

# A process for each place a long run has in this machine's queue: a place is a processor, a third of them stays free.
# Half are checkers and half run the tests; once all is checked as many more run tests in the checkers' place. Stryker's
# own default, all processors but one (its docs' `concurrency`), leaves nothing to whoever works on the machine.
WORKERS = str(LONG)
FAILED = frozenset({"Survived", "NoCoverage"})
CAUGHT = frozenset({"Killed", "Timeout"})
MADE = re.compile(r"Instrumented \d+ source file\(s\) with (\d+) mutant\(s\)")


class JsonReporter(TypedDict):
    fileName: str


class Config(TypedDict):
    testRunner: str
    mutate: list[str]
    jsonReporter: JsonReporter


class Position(TypedDict):
    line: int
    column: int


class Location(TypedDict):
    start: Position
    end: Position


class Mutant(TypedDict):
    status: str
    mutatorName: str
    replacement: NotRequired[str]
    location: Location
    static: NotRequired[bool]
    killedBy: NotRequired[list[str]]
    coveredBy: NotRequired[list[str]]


class FileResult(TypedDict):
    mutants: list[Mutant]


class OneTest(TypedDict):
    id: str


class FileOfTests(TypedDict):
    tests: list[OneTest]


# Stryker writes more at every level than is read here, and a report written back holds all of it: the types inside
# take this configuration too (pydantic's docs, Configuration propagation, read 2026-12-26)
@with_config(ConfigDict(extra="allow"))
class Report(TypedDict):
    files: dict[str, FileResult]
    testFiles: NotRequired[dict[str, FileOfTests]]


CONFIG = TypeAdapter(Config)
REPORT = TypeAdapter(Report)


class Said(NamedTuple):
    """How Stryker ended, and how many mutants it said it made of what it was given."""

    code: int
    made: int


class Ran(NamedTuple):
    """A run of Stryker: the report it wrote, if it wrote one, and how it ended."""

    report: Report | None
    code: int
    made: int


def named(file: str, mutant: Mutant) -> str:
    """A mutant as `<file>:<line>:<column> <mutator> <status>, replaced by <code>`, the code on one line."""
    start = mutant["location"]["start"]
    code = " ".join(mutant.get("replacement", "").split())
    said = f"{file}:{start['line']}:{start['column']} {mutant['mutatorName']} {mutant['status']}"
    return f"{said}, replaced by {code}" if code else said


def in_scope(file: str, line: int, mutate: list[str]) -> bool:
    """Whether Stryker's `--mutate` entries take this line: a whole file, or a `file:first-last` range holding it."""
    for target in mutate:
        name, _, span = target.partition(":")
        first, _, last = span.partition("-")
        if name == file and (not span or int(first) <= line <= int(last)):
            return True
    return False


def stryker(args: list[str]) -> Said:
    """Run Stryker with these arguments and pass on what it says; its verdict on mutants is read from its report."""
    made = 0
    command = ["pnpm", "exec", "stryker", "run", *args]
    with subprocess.Popen(  # noqa: S603 - pnpm from PATH, with the check's own arguments
        command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace"
    ) as run:
        for line in run.stdout or ():
            print(line, end="", flush=True)
            made = int((firsts(MADE, line) or [str(made)])[0])
    return Said(run.returncode, made)


def written(file: Path) -> int | None:
    """When the file was last written, in nanoseconds; None when there is none."""
    return file.stat().st_mtime_ns if file.is_file() else None


def ran(config_path: Path, mutate: list[str], more: list[str]) -> Ran:
    """Run Stryker on these files and ranges under this config, and read the report it writes.

    --allowEmpty: a change of types only (a union widened) leaves no mutant and so no test to run; Stryker then ends
    well and writes no report. --reporters: the config's clear-text would print the unkilled mutants of every earlier
    run beside this one's.
    """
    result = Path(CONFIG.validate_json(config_path.read_text())["jsonReporter"]["fileName"])
    # the report's own stamp before and after, never the clock: a file system stamps a file a tick behind the clock,
    # so a report written at once after the clock was read can look older than the run that wrote it
    before = written(result)
    run = [config_path.name, "--mutate", ",".join(mutate), "--allowEmpty", "--reporters", "progress,json"]
    said = stryker([*run, "--concurrency", WORKERS, *more])
    if written(result) in (None, before):
        return Ran(None, *said)
    return Ran(REPORT.validate_json(result.read_text()), *said)


def unreported(config: str, done: Ran) -> list[str]:
    """What is wrong with a run that wrote no report: nothing when it ended well and there was no mutant to make."""
    if done.code:
        return [f"{config}: Stryker wrote no report and ended with {done.code}"]
    if done.made:
        return [f"{config}: no test runs any of the {done.made} mutants"]
    print(f"{config}: no mutant in what is mutated")
    return []
