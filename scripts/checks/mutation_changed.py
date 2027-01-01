# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Mutate what a change touches: every line it adds or edits since `origin/main`, and every new file.

A run of its own, by the names of its stages (`<package>:mutation-changed`), never part of the gate, and made before a
push, while the change still differs from `origin/main`.

For each Stryker config named, it takes the package's changed lines that the config's `mutate` globs cover
(`git diff -U0 --merge-base origin/main`, the working tree against the commit it left main at, so a line main changed
since is not counted, and the untracked files git would add), and runs Stryker on those ranges only, piece by piece
(`mutation_pieces.py`): a mutant that survived every test, or that no test runs, fails the check, named with its file,
line, column, mutator and replacement. A change with nothing to mutate passes at once. Started at a turn it may ask for
again, it ends between two pieces with the code of HEAVY_TURN_AGAIN, and the next start goes on from there.

With `--whole` the files about sign-in and rights are mutated whole beside it, each held to a floor of its own
(`strict_mutation.py`). That is one long run, and it keeps its turn to the end: incremental, so an unchanged mutant is
not run twice; not with the `command` test runner, which reports no tests, so Stryker could not see a test change and
would keep an old survivor. An incremental report holds every earlier run's mutants too, so only those on the lines
asked for are read, and Stryker's own list of them is not printed.

    uv run python ../../../scripts/checks/mutation_changed.py stryker.config.json    (from the package's folder)
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path
from typing import NamedTuple

from jscpd_files import glob_regex
from mutation_pieces import PATIENCE, Pace, Work, in_pieces
from mutation_tests import Suite, WholeSuite
from parsing import groups
from repo import report
from strict_mutation import strict_files, under_floor
from stryker_run import CAUGHT, CONFIG, FAILED, REPORT, Config, Report, in_scope, named, ran, unreported

BASE = "origin/main"
WHOLE = "--whole"
HUNK = re.compile(r"^@@ -\S+ \+(\d+)(?:,(\d+))? @@", re.MULTILINE)


class Scope(NamedTuple):
    """What a change touches: Stryker's `--mutate` entries, the strict files to mutate whole, and every file's name."""

    mutate: list[str]
    strict: list[str]
    touched: list[str]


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


def listed(*where: str) -> list[str]:
    """The files git tracks or would add there, by their names from the package's folder."""
    return [
        f for f in git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", *where).split("\0") if f
    ]


def scope(config: Config) -> Scope:
    """What of the package this change touches, as a config covers it."""
    # --default-prefix: a person's diff.noprefix or diff.mnemonicPrefix would hide every `+++ b/` name otherwise
    # --merge-base: once main moves on, a plain diff against it counts the lines this copy still has the old way
    against = ["--relative", "--merge-base", BASE, "--", "."]
    ranges = changed_ranges(git("diff", "--ignore-submodules=all", "-U0", "--no-color", "--default-prefix", *against))
    new_files = [f for f in git("ls-files", "--others", "--exclude-standard", "--", ".").splitlines() if f]
    named = git("diff", "--ignore-submodules=all", "--name-only", "--no-renames", *against)
    touched = [*named.splitlines(), *new_files]
    strict = strict_files(
        [f for f in listed("src") if covered(f, config["mutate"]) and Path(f).is_file()],
        [f for f in touched if f.startswith(("src/", "test/"))],
        keeps_results=config["testRunner"] != "command",
    )
    return Scope(targets(ranges, new_files, config["mutate"]), strict, touched)


def at_once(config_path: Path, touches: Scope) -> list[str]:
    """What fails when the strict files are mutated whole beside the changed lines, all in one run."""
    config = CONFIG.validate_json(config_path.read_text())
    whole = [*touches.strict, *(t for t in touches.mutate if t.split(":")[0] not in touches.strict)]
    more: list[str] = []
    if config["testRunner"] != "command":  # the command runner names no tests, so a changed test would go unseen
        incremental = f"reports/mutation/stryker-changed-{config_path.stem}.json"  # beside the reports git ignores
        try_again(Path(incremental))
        more = ["--incremental", "--incrementalFile", incremental]
    done = ran(config_path, whole, [*PATIENCE, *more])
    if done.report is None:
        return unreported(config_path.name, done)
    changed = survivors(done.report, touches.mutate)
    return changed + [line for line in below(done.report, touches.strict) if line not in changed]


def check(config_path: Path, pace: Pace, *, is_whole: bool = False) -> list[str] | None:
    """What fails under one Stryker config: a mutant no test kills on a changed line, a strict file, or no report.
    Nothing at all when the run lets its turn go with more to do."""
    config = CONFIG.validate_json(config_path.read_text())
    touches = scope(config)
    if not touches.mutate and not (is_whole and touches.strict):
        print(f"{config_path.name}: nothing to mutate")
        return []
    if is_whole:
        return at_once(config_path, touches)
    tests = WholeSuite(listed(":/")) if config["testRunner"] == "command" else Suite(listed("."))
    mutate: dict[str, list[str]] = {}
    for target in touches.mutate:
        mutate.setdefault(target.split(":")[0], []).append(target)
    return in_pieces(Work(config_path, mutate, tests, [f for f in touches.touched if f in tests.digests]), pace)


def main(args: list[str]) -> int:
    """Check each Stryker config named; exit 1 when a mutant survives on a changed line or a strict file is too low,
    and with the code of HEAVY_TURN_AGAIN when there is more to do at another turn."""
    pace = Pace()
    found: list[str] = []
    for config in [Path(name) for name in args if name != WHOLE]:
        failed = check(config, pace, is_whole=WHOLE in args)
        if failed is None:
            print("mutation on changed lines: the turn goes to whoever waits; what is done is kept")
            return pace.code
        found += failed
    return report(found, f"mutation on changed lines: {len(found)} failed (survived, run by no test, or no report)")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
