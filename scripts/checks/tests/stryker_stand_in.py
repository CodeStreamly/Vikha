# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A Stryker for the tests of the mutation checks: it answers as 10.1.1 does with the Vitest runner, from a list of
mutants that says which test files run each and which catch it."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import NamedTuple

import pytest
import stryker_run
from gitrepo import new_repo, run_git, write_file
from parsing import groups
from stryker_run import Location, Mutant, Report, Said

REPORT = "reports/mutation/mutation.json"
CONFIG = "stryker.config.json"
SPAN = re.compile(r"^([^:]+)(?::(\d+)(?::(\d+))?-(\d+)(?::(\d+))?)?$")


def make_location(line: int, start: int = 7, end: int = 9) -> Location:
    """A place on one line of a file, its columns counted from 1 as in a report."""
    return {"start": {"line": line, "column": start}, "end": {"line": line, "column": end}}


def make_package(tmp_path: Path, runner: str = "vitest") -> Path:
    """A package on main with src/money.ts and a Stryker config for `runner`, cloned so `origin/main` exists."""
    origin = new_repo(tmp_path / "origin")
    write_file(origin, "src/money.ts", "export const a = 1;\n")
    write_file(origin, ".gitignore", "reports\n")
    config = {"testRunner": runner, "mutate": ["src/**/*.ts"], "jsonReporter": {"fileName": REPORT}}
    write_file(origin, CONFIG, json.dumps(config))
    run_git(origin, "add", "--all")
    run_git(origin, "commit", "-q", "-m", "package")
    run_git(tmp_path, "clone", "-q", str(origin), "copy")
    return tmp_path / "copy"


class Made(NamedTuple):
    """A mutant of a source file: the tests that run it and those of them that catch it, by the test file's name."""

    file: str
    line: int
    run_by: str = ""
    caught_by: str = ""
    is_static: bool = False  # code that runs as its file loads
    status: str = ""  # what Stryker says of it with no test: it does not compile, or a comment leaves it out


def is_asked(entry: str, mutant: Made) -> bool:
    """Whether a `--mutate` entry takes this mutant whole; its columns count from 0, the report's from 1."""
    [(file, first, start, last, end)] = groups(SPAN, entry)
    if not first:
        return file == mutant.file
    begins, ends = (int(first), int(start or 0)), (int(last), int(end or 10_000))
    return file == mutant.file and begins <= (mutant.line, 6) and (mutant.line, 8) <= ends


class Stryker:
    """Answers each run from its mutants, and remembers how it was called."""

    def __init__(self, folder: Path, *mutants: Made) -> None:
        self.folder = folder
        self.mutants = list(mutants)
        self.calls: list[dict[str, str]] = []
        self.breaks_at = 0

    def tests(self) -> list[str]:
        """The test files there are now."""
        return sorted(str(file.relative_to(self.folder)) for file in self.folder.glob("test/**/*.test.ts"))

    def answer(self, mutant: Made, tests: list[str]) -> Mutant:
        """What the report says of a mutant after these tests."""
        runs = [test for test in tests if test in mutant.run_by.split()]
        caught = [test for test in runs if test in mutant.caught_by.split()]
        found: Mutant = {
            "status": "Killed" if caught else "Survived",
            "mutatorName": "Arithmetic",
            "replacement": "{\n  }",
            "location": make_location(mutant.line),
            "static": mutant.is_static,
            "coveredBy": [f"{test}#0" for test in runs],
            "killedBy": [f"{test}#0" for test in caught[:1]],
        }
        if mutant.status:
            found["status"] = mutant.status
        elif not runs:
            found["status"] = "Ignored" if mutant.is_static else "NoCoverage"
        return found

    def __call__(self, args: list[str]) -> Said:
        """A run: the report it writes, unless no test comes to the files or it breaks."""
        asked = flags(args)
        self.calls.append(asked)
        if len(self.calls) == self.breaks_at:
            return Said(1, 0)
        entries = asked["--mutate"].split(",")
        made = [one for one in self.mutants if any(is_asked(entry, one) for entry in entries)]
        given = asked["--testFiles"].split(",") if "--testFiles" in asked else self.tests()
        files = {entry.partition(":")[0] for entry in entries}
        given = [test for test in given if any(file in (self.folder / test).read_text() for file in files)]
        if not given:
            return Said(0, len(made))
        found: Report = {
            "files": {
                file: {"mutants": [self.answer(one, given) for one in made if one.file == file]}
                for file in {one.file for one in made}
            },
            "testFiles": {test: {"tests": [{"id": f"{test}#0"}]} for test in given},
        }
        write_file(self.folder, REPORT, json.dumps(found))
        return Said(0, len(made))


def flags(args: list[str]) -> dict[str, str]:
    """The options a run was given, each with its value."""
    rest = [arg for arg in args[1:] if arg != "--allowEmpty"]
    return dict(zip(rest[::2], rest[1::2], strict=True))


def standing(monkeypatch: pytest.MonkeyPatch, folder: Path, *mutants: Made) -> Stryker:
    """Stands in the package with this Stryker in place of the real one."""
    monkeypatch.chdir(folder)
    made = Stryker(folder, *mutants)
    monkeypatch.setattr(stryker_run, "stryker", made)
    return made
