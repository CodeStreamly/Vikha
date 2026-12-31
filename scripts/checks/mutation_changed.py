# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Mutate what a change touches: every line it adds or edits since `origin/main`, and every new file.

A run of its own, by the names of its stages (`<package>:mutation-changed`), never part of the gate, and made before a
push, while the change still differs from `origin/main`.

For each Stryker config named, it takes the package's changed lines that the config's `mutate` globs cover
(`git diff -U0 --merge-base origin/main`, the working tree against the commit it left main at, so a line main changed
since is not counted, and the untracked files git would add), runs Stryker on those ranges only
(`--mutate file:start-end`, incremental, so an unchanged mutant is not run twice; not with the `command` test runner,
which reports no tests, so Stryker could not see a test change and would keep an old survivor), and reads the config's
JSON report: a mutant that survived, or that no test runs, fails the check, named with its file, line, column, mutator
and replacement. Stryker's own list of mutants is not printed: an incremental report holds every earlier run's too,
so it named lines the change never touched. A change with nothing to mutate passes at once. With `--whole` the files
about sign-in and rights are mutated whole beside it, each held to a floor of its own (`strict_mutation.py`).

    uv run python ../../../scripts/checks/mutation_changed.py stryker.config.json    (from the package's folder)
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path
from typing import NotRequired, TypedDict

from jscpd_files import glob_regex
from parsing import groups
from pydantic import ConfigDict, TypeAdapter, with_config
from repo import report
from strict_mutation import strict_files, under_floor

BASE = "origin/main"
WHOLE = "--whole"
# a third of the processors: one run takes three packages at once, and Stryker's own default, all of them but
# one for each run (its docs' `concurrency`), leaves nothing to whoever works on the machine
WORKERS = "33%"
FAILED = frozenset({"Survived", "NoCoverage"})
CAUGHT = frozenset({"Killed", "Timeout"})
HUNK = re.compile(r"^@@ -\S+ \+(\d+)(?:,(\d+))? @@", re.MULTILINE)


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


class Mutant(TypedDict):
    status: str
    mutatorName: str
    replacement: NotRequired[str]
    location: Location


class FileResult(TypedDict):
    mutants: list[Mutant]


# Stryker writes more at every level than is read here, and a report written back holds all of it: the types inside
# take this configuration too (pydantic's docs, Configuration propagation, read 2026-12-26)
@with_config(ConfigDict(extra="allow"))
class Report(TypedDict):
    files: dict[str, FileResult]


CONFIG = TypeAdapter(Config)
REPORT = TypeAdapter(Report)


def changed_ranges(diff: str) -> dict[str, list[tuple[int, int]]]:
    """The lines each file gains or edits in a `git diff -U0`, as first and last line; a hunk that only removes none."""
    out: dict[str, list[tuple[int, int]]] = {}
    for part in diff.split("\ndiff --git "):
        name = re.search(r"^\+\+\+ b/(.+)$", part, re.MULTILINE)
        if name is None:
            continue
        spans = [(int(hunk[0]), int(hunk[1] or "1")) for hunk in groups(HUNK, part)]
        out[name.group(1)] = [(start, start + count - 1) for start, count in spans if count > 0]
    return {file: ranges for file, ranges in out.items() if ranges}


def covered(path: str, globs: list[str]) -> bool:
    """Whether a config's `mutate` globs take a file: some glob matches it and no `!` glob leaves it out."""
    taken = any(glob_regex(g).match(path) for g in globs if not g.startswith("!"))
    return taken and not any(glob_regex(g[1:]).match(path) for g in globs if g.startswith("!"))


def targets(ranges: dict[str, list[tuple[int, int]]], new_files: list[str], globs: list[str]) -> list[str]:
    """Stryker's `--mutate` entries: each changed range of a covered file, and each covered new file whole."""
    spans = [f"{file}:{first}-{last}" for file, pairs in sorted(ranges.items()) for first, last in pairs]
    whole = [file for file in sorted(new_files) if file not in ranges]
    return [t for t in spans + whole if covered(t.split(":")[0], globs)]


def in_scope(file: str, line: int, mutate: list[str]) -> bool:
    """Whether Stryker's `--mutate` entries take this line: a whole file, or a `file:first-last` range holding it."""
    for target in mutate:
        name, _, span = target.partition(":")
        first, _, last = span.partition("-")
        if name == file and (not span or int(first) <= line <= int(last)):
            return True
    return False


def named(file: str, mutant: Mutant) -> str:
    """A mutant as `<file>:<line>:<column> <mutator> <status>, replaced by <code>`, the code on one line."""
    start = mutant["location"]["start"]
    code = " ".join(mutant.get("replacement", "").split())
    said = f"{file}:{start['line']}:{start['column']} {mutant['mutatorName']} {mutant['status']}"
    return f"{said}, replaced by {code}" if code else said


def survivors(result: Report, mutate: list[str]) -> list[str]:
    """Each mutant of this run's lines no test killed, as `named` says it.

    With `--incremental` Stryker keeps every mutant out of the `--mutate` ranges in its report, with the result of an
    earlier run (its incremental docs, read 2026-12-17): those are not this change's and are left out.
    """
    return [
        named(file, m)
        for file, found in sorted(result["files"].items())
        for m in found["mutants"]
        if m["status"] in FAILED and in_scope(file, m["location"]["start"]["line"], mutate)
    ]


def below(result: Report, strict: list[str]) -> list[str]:
    """Each strict file whose tests catch less than its floor, then every place in it no test noticed."""
    out: list[str] = []
    for file in strict:
        found = result["files"].get(file, {"mutants": []})["mutants"]
        missed = [m for m in found if m["status"] in FAILED]
        said = under_floor(file, sum(m["status"] in CAUGHT for m in found), len(missed))
        out += [] if said is None else [said, *(named(file, m) for m in missed)]
    return out


def git(*args: str) -> str:
    """Git's output for these arguments, run in the package's folder."""
    done = subprocess.run(["git", *args], capture_output=True, check=True, text=True)  # noqa: S603, S607 - git from PATH
    return done.stdout


def stryker(args: list[str]) -> int:
    """Run Stryker with these arguments and give its exit code; its verdict on mutants is read from its report."""
    done = subprocess.run(["pnpm", "exec", "stryker", "run", *args], check=False)  # noqa: S603, S607 - pnpm from PATH
    return done.returncode


def written(file: Path) -> int | None:
    """When the file was last written, in nanoseconds; None when there is none."""
    return file.stat().st_mtime_ns if file.is_file() else None


def try_again(incremental: Path) -> None:
    """Take each mutant an earlier run failed on out of the incremental report, so that this run tries it anew.

    Stryker keeps such a result until a test newly covers the mutant, and counts a test only for what its body runs: a
    constant, read as its file loads, stayed "run by no test" after its test was written (`incremental-differ.js` of
    10.1.1, read 2026-12-26).
    """
    if not incremental.is_file():
        return
    kept = REPORT.validate_json(incremental.read_text())
    for found in kept["files"].values():
        found["mutants"] = [m for m in found["mutants"] if m["status"] not in FAILED]
    incremental.write_bytes(REPORT.dump_json(kept))


def scope(config: Config) -> tuple[list[str], list[str]]:
    """The changed ranges and new files a config covers, and the strict files to mutate whole beside them."""
    # --default-prefix: a person's diff.noprefix or diff.mnemonicPrefix would hide every `+++ b/` name otherwise
    # --merge-base: once main moves on, a plain diff against it counts the lines this copy still has the old way
    against = ["--relative", "--merge-base", BASE, "--", "."]
    ranges = changed_ranges(git("diff", "--ignore-submodules=all", "-U0", "--no-color", "--default-prefix", *against))
    new_files = [f for f in git("ls-files", "--others", "--exclude-standard", "--", ".").splitlines() if f]
    named = git("diff", "--ignore-submodules=all", "--name-only", "--no-renames", *against)
    touched = [*named.splitlines(), *new_files]
    sources = git("ls-files", "--cached", "--others", "--exclude-standard", "--", "src").splitlines()
    strict = strict_files(
        [f for f in sources if covered(f, config["mutate"]) and Path(f).is_file()],
        [f for f in touched if f.startswith(("src/", "test/"))],
        keeps_results=config["testRunner"] != "command",
    )
    return targets(ranges, new_files, config["mutate"]), strict


def check(config_path: Path, *, is_whole: bool = False) -> list[str]:
    """What fails under one Stryker config: a mutant no test kills on a changed line, a strict file, or no report."""
    config = CONFIG.validate_json(config_path.read_text())
    mutate, held = scope(config)
    strict = held if is_whole else []
    whole = [*strict, *(t for t in mutate if t.split(":")[0] not in strict)]
    if not whole:
        print(f"{config_path.name}: nothing to mutate")
        return []
    # --allowEmpty: a change of types only (a union widened) leaves no mutant and so no test to run; Stryker then ends
    # well and writes no report, which is no failure. Any other run that writes no report fails.
    # --reporters: the config's clear-text would print the unkilled mutants of every earlier run beside this one's
    run = [config_path.name, "--mutate", ",".join(whole), "--allowEmpty", "--reporters", "progress,json"]
    run += ["--concurrency", WORKERS]
    if config["testRunner"] != "command":  # the command runner names no tests, so a changed test would go unseen
        incremental = f"reports/mutation/stryker-changed-{config_path.stem}.json"  # beside the reports git ignores
        try_again(Path(incremental))
        run += ["--incremental", "--incrementalFile", incremental]
    result = Path(config["jsonReporter"]["fileName"])
    # the report's own stamp before and after, never the clock: a file system stamps a file a tick behind the clock,
    # so a report written at once after the clock was read can look older than the run that wrote it
    before = written(result)
    code = stryker(run)
    if written(result) in (None, before):
        if code == 0:
            print(f"{config_path.name}: no mutant in what is mutated")
            return []
        return [f"{config_path.name}: Stryker wrote no report at {result}"]
    read = REPORT.validate_json(result.read_text())
    changed = survivors(read, mutate)
    return changed + [line for line in below(read, strict) if line not in changed]


def main(args: list[str]) -> int:
    """Check each Stryker config named; exit 1 when a mutant survives on a changed line or a strict file is too low."""
    configs = [Path(name) for name in args if name != WHOLE]
    found = [line for config in configs for line in check(config, is_whole=WHOLE in args)]
    return report(found, f"mutation on changed lines: {len(found)} failed (survived, run by no test, or no report)")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
