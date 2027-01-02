# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Mutate what changed since a commit: every line added or edited, and every new file, pushed or not.

A run of its own, by the names of its stages (`<package>:mutation-changed`), never part of the gate. It begins at the
commit the config's last green run came to (`mutation_kept.py`), at the one `--since` names, or, where neither can be
used, where the copy left `origin/main`; it says which.

For each Stryker config named, it takes the package's changed lines that the config's `mutate` globs cover
(`git diff -U0 --merge-base`, the working tree against the commit, so a line main changed after the copy left it is not
counted, and the untracked files git would add), and runs Stryker on those ranges only, piece by piece
(`mutation_pieces.py`): a mutant that survived every test, or that no test runs, fails the check, named with its file,
line, column, mutator and replacement. A change with nothing to mutate passes at once. Started at a turn it may ask for
again, it ends between two pieces with the code of HEAVY_TURN_AGAIN, and the next start goes on from there.

With `--whole` the files about sign-in, rights and money are mutated whole beside it, each held to a floor of its own
(`strict_mutation.py`). That is one long run, and it keeps its turn to the end: incremental, so an unchanged mutant is
not run twice; not with the `command` test runner, which reports no tests, so Stryker could not see a test change and
would keep an old survivor. An incremental report holds every earlier run's mutants too, so only those on the lines
asked for are read, and Stryker's own list of them is not printed.

With `--strict` only the files about sign-in, rights and money are taken, none of the ordinary ones: their changed
lines, or the whole of each with `--whole`. Such a run and one without it keep each other's results, in either order.

    uv run python ../../../scripts/checks/mutation_changed.py stryker.config.json    (from the package's folder)
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path
from typing import NamedTuple

from jscpd_files import glob_regex
from mutation_kept import begins
from mutation_pieces import PATIENCE, Pace, Work, in_pieces
from mutation_tests import Suite, WholeSuite
from parsing import groups
from repo import git as git_in
from repo import report
from strict_mutation import strict_files, under_floor
from stryker_run import CAUGHT, CONFIG, FAILED, REPORT, Config, Report, in_scope, named, ran, unreported

HUNK = re.compile(r"^@@ -\S+ \+(\d+)(?:,(\d+))? @@", re.MULTILINE)
FOUND = 3  # the exit of a run that looked at every line and has finds: scripts/quality.sh moves the kept commit by it


class Asked(argparse.Namespace):
    """What the command line asks for."""

    whole = strict = False
    since = ""
    configs: list[Path]


class Scope(NamedTuple):
    """What a change touches: Stryker's `--mutate` entries, and every file's name."""

    mutate: list[str]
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


def scope(config: Config, since: str) -> Scope:
    """What of the package was touched since a commit, as a config covers it."""
    # --default-prefix: a person's diff.noprefix or diff.mnemonicPrefix would hide every `+++ b/` name otherwise
    # --merge-base: once main moves on, a plain diff against it counts the lines this copy still has the old way
    against = ["--relative", "--merge-base", since, "--", "."]
    ranges = changed_ranges(git("diff", "--ignore-submodules=all", "-U0", "--no-color", "--default-prefix", *against))
    new_files = [f for f in git("ls-files", "--others", "--exclude-standard", "--", ".").splitlines() if f]
    named = git("diff", "--ignore-submodules=all", "--name-only", "--no-renames", *against)
    return Scope(targets(ranges, new_files, config["mutate"]), [*named.splitlines(), *new_files])


def strict_ones(config: Config, touched: list[str]) -> list[str]:
    """The strict files a config covers that these touched files ask to break whole."""
    return strict_files(
        [f for f in listed("src") if covered(f, config["mutate"]) and Path(f).is_file()],
        [f for f in touched if f.startswith(("src/", "test/"))],
        keeps_results=config["testRunner"] != "command",
    )


def work_on(config_path: Path, touches: Scope, *, is_part: bool) -> Work:
    """What the pieces are made of: what to mutate by source file, and the package's tests as they are now."""
    config = CONFIG.validate_json(config_path.read_text())
    tests = WholeSuite(listed(":/")) if config["testRunner"] == "command" else Suite(listed("."))
    mutate: dict[str, list[str]] = {}
    for target in touches.mutate:
        mutate.setdefault(target.split(":")[0], []).append(target)
    return Work(config_path, mutate, tests, [f for f in touches.touched if f in tests.digests], is_part)


def at_once(config_path: Path, mutate: list[str], strict: list[str]) -> list[str]:
    """What fails when the strict files are mutated whole beside the changed lines, all in one run."""
    config = CONFIG.validate_json(config_path.read_text())
    whole = [*strict, *(t for t in mutate if t.split(":")[0] not in strict)]
    more: list[str] = []
    if config["testRunner"] != "command":  # the command runner names no tests, so a changed test would go unseen
        incremental = f"reports/mutation/stryker-changed-{config_path.stem}.json"  # beside the reports git ignores
        try_again(Path(incremental))
        more = ["--incremental", "--incrementalFile", incremental]
    done = ran(config_path, whole, [*PATIENCE, *more])
    if done.report is None:
        return unreported(config_path.name, done)
    changed = survivors(done.report, mutate)
    return changed + [line for line in below(done.report, strict) if line not in changed]


def begun_at(config_path: Path) -> tuple[str, str]:
    """The commit a config of the package this runs in begins at when none is named, and why there."""
    root = Path(git("rev-parse", "--show-toplevel").strip())
    return begins(root, git("rev-parse", "--show-prefix").strip() + config_path.name)


def check(config_path: Path, pace: Pace, asked: Asked) -> list[str] | None:
    """What fails under one Stryker config: a mutant no test kills on a changed line, a strict file, or no report.
    Nothing at all when the run lets its turn go with more to do."""
    config = CONFIG.validate_json(config_path.read_text())
    since, why = (asked.since, "named by hand") if asked.since else begun_at(config_path)
    print(f"{config_path.name}: the lines changed since {since[:12]} ({why})")
    touches = scope(config, since)
    strict = strict_ones(config, touches.touched) if asked.strict or asked.whole else []
    if asked.strict:
        touches = touches._replace(mutate=[t for t in touches.mutate if t.split(":")[0] in strict])
    if not touches.mutate and not (asked.whole and strict):
        print(f"{config_path.name}: nothing to mutate")
        return []
    if asked.whole:
        return at_once(config_path, touches.mutate, strict)
    return in_pieces(work_on(config_path, touches, is_part=asked.strict or bool(asked.since)), pace)


def main(args: list[str]) -> int:
    """Check each Stryker config named; exit FOUND when a mutant survives on a changed line, 1 when a run broke off or a
    strict file is too low, and the code of HEAVY_TURN_AGAIN when there is more to do at another turn."""
    parser = argparse.ArgumentParser(description="Mutate the lines changed since a commit.")
    parser.add_argument("--whole", action="store_true", help="also every strict file, whole")
    parser.add_argument("--strict", action="store_true", help="the strict files alone")
    parser.add_argument("--since", metavar="COMMIT", help="where to begin, instead of where the last green run ended")
    parser.add_argument("configs", nargs="*", type=Path)
    asked = parser.parse_args(args, Asked())
    if named_one := asked.since:
        asked.since = git_in(Path.cwd(), "rev-parse", "--verify", "--end-of-options", f"{named_one}^{{commit}}")
        if not asked.since:
            parser.error(f"--since {named_one}: this copy knows no such commit")
    pace = Pace()
    found: list[str] = []
    for config in asked.configs:
        failed = check(config, pace, asked)
        if failed is None:
            print("mutation on changed lines: the turn goes to whoever waits; what is done is kept")
            return pace.code
        found += failed
    code = report(found, f"mutation on changed lines: {len(found)} failed (survived, run by no test, or no report)")
    return FOUND if code and not pace.is_cut and not asked.whole else code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
