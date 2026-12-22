# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Mutation on changed lines: which lines a change touches, which a config mutates, and a survivor failing the check."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import mutation_changed as guard
import pytest
from gitrepo import new_repo, run_git, write_file

DIFF = """diff --git a/src/money.ts b/src/money.ts
index 1..2 100644
--- a/src/money.ts
+++ b/src/money.ts
@@ -3 +3 @@ export const a = 1;
-old
+new
@@ -10,0 +11,3 @@ x
+one
+two
+three
@@ -20,2 +23,0 @@ y
-gone
-gone
diff --git a/src/removed.ts b/src/removed.ts
--- a/src/removed.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-a
-b
diff --git a/src/only.ts b/src/only.ts
--- a/src/only.ts
+++ b/src/only.ts
@@ -4,2 +3,0 @@
-a
-b
"""


def test_a_diff_gives_the_lines_each_file_gains_or_edits_and_nothing_for_removals() -> None:
    assert guard.changed_ranges(DIFF) == {"src/money.ts": [(3, 3), (11, 13)]}


@pytest.mark.parametrize(
    ("path", "taken"),
    [("src/money.ts", True), ("src/a/b.ts", True), ("src/main.ts", False), ("test/money.test.ts", False)],
)
def test_a_config_takes_the_files_its_globs_match_but_not_those_it_leaves_out(path: str, taken: bool) -> None:
    assert guard.covered(path, ["src/**/*.ts", "!src/main.ts"]) is taken


def test_the_targets_are_the_changed_ranges_and_the_new_files_a_config_covers() -> None:
    ranges = {"src/money.ts": [(3, 3), (11, 13)], "src/main.ts": [(1, 2)], "README.md": [(1, 1)]}
    assert guard.targets(ranges, ["src/fresh.ts", "test/fresh.test.ts"], ["src/**/*.ts", "!src/main.ts"]) == [
        "src/money.ts:3-3",
        "src/money.ts:11-13",
        "src/fresh.ts",
    ]


def make_result(*mutants: tuple[str, int, str]) -> guard.Report:
    """A Stryker report of src/money.ts with these mutants, each from column 7: status, line and mutator."""
    found: list[guard.Mutant] = [
        {
            "status": status,
            "mutatorName": mutator,
            "replacement": "{\n  }",
            "location": {"start": {"line": line, "column": 7}},
        }
        for status, line, mutator in mutants
    ]
    return {"files": {"src/money.ts": {"mutants": found}}}


def test_a_survivor_and_a_mutant_no_test_runs_are_named_and_killed_ones_are_not() -> None:
    result = make_result(
        ("Killed", 3, "ArithmeticOperator"),
        ("Survived", 11, "EqualityOperator"),
        ("Timeout", 12, "BlockStatement"),
        ("NoCoverage", 13, "StringLiteral"),
    )
    assert guard.survivors(result, ["src/money.ts:3-3", "src/money.ts:11-13"]) == [
        "src/money.ts:11:7 EqualityOperator Survived, replaced by { }",
        "src/money.ts:13:7 StringLiteral NoCoverage, replaced by { }",
    ]


def test_a_mutant_whose_report_gives_no_replacement_is_still_named() -> None:
    result: guard.Report = {
        "files": {
            "src/money.ts": {
                "mutants": [
                    {"status": "Survived", "mutatorName": "Block", "location": {"start": {"line": 3, "column": 1}}}
                ]
            }
        }
    }
    assert guard.survivors(result, ["src/money.ts:3-3"]) == ["src/money.ts:3:1 Block Survived"]


def test_a_survivor_outside_the_mutated_lines_is_an_old_result_and_not_named() -> None:
    result = make_result(
        ("Survived", 2, "StringLiteral"), ("Survived", 7, "StringLiteral"), ("NoCoverage", 30, "Block")
    )
    assert guard.survivors(result, ["src/money.ts:7-9", "src/fresh.ts"]) == [
        "src/money.ts:7:7 StringLiteral Survived, replaced by { }"
    ]


def test_a_new_file_is_mutated_whole_so_each_of_its_survivors_is_named() -> None:
    assert guard.survivors(make_result(("Survived", 40, "StringLiteral")), ["src/money.ts"]) == [
        "src/money.ts:40:7 StringLiteral Survived, replaced by { }"
    ]


def make_package(tmp_path: Path, runner: str = "vitest") -> Path:
    """A package on main with src/money.ts and a Stryker config for `runner`, cloned so `origin/main` exists."""
    origin = new_repo(tmp_path / "origin")
    write_file(origin, "src/money.ts", "export const a = 1;\n")
    config = {
        "testRunner": runner,
        "mutate": ["src/**/*.ts"],
        "jsonReporter": {"fileName": "reports/mutation/mutation.json"},
    }
    write_file(origin, "stryker.config.json", json.dumps(config))
    run_git(origin, "add", "--all")
    run_git(origin, "commit", "-q", "-m", "package")
    run_git(tmp_path, "clone", "-q", str(origin), "copy")
    return tmp_path / "copy"


def test_a_change_with_nothing_to_mutate_passes_without_running_stryker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    monkeypatch.chdir(package)
    calls: list[list[str]] = []
    monkeypatch.setattr(guard, "stryker", calls.append)
    assert (guard.main(["stryker.config.json"]), calls) == (0, [])


def run_on_change(
    package: Path, monkeypatch: pytest.MonkeyPatch, *mutants: tuple[str, int, str]
) -> tuple[list[str], list[list[str]]]:
    """What the check finds when src/money.ts gains a second line and Stryker reports these mutants, and its calls."""
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    monkeypatch.chdir(package)
    calls: list[list[str]] = []

    def stryker(args: list[str]) -> int:
        calls.append(args)
        write_file(package, "reports/mutation/mutation.json", json.dumps(make_result(*mutants)))
        return 0

    monkeypatch.setattr(guard, "stryker", stryker)
    return guard.check(Path("stryker.config.json")), calls


def test_a_survivor_on_a_changed_line_fails_and_stryker_mutates_only_that_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    kept = ("Survived", 1, "StringLiteral")  # left in the incremental report by an earlier run, out of this change
    assert run_on_change(package, monkeypatch, ("Survived", 2, "Arithmetic"), kept) == (
        ["src/money.ts:2:7 Arithmetic Survived, replaced by { }"],
        [
            [
                "stryker.config.json",
                "--mutate",
                "src/money.ts:2-2",
                "--allowEmpty",
                "--reporters",
                "progress,json",
                "--incremental",
                "--incrementalFile",
                "reports/mutation/stryker-changed-stryker.config.json",
            ]
        ],
    )


def test_the_stage_s_output_names_the_changed_line_and_no_line_an_earlier_run_left_in_the_report(
    tmp_path: Path, capfd: pytest.CaptureFixture[str]
) -> None:
    package = make_package(tmp_path)
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    kept, changed = ("NoCoverage", 1, "StringLiteral"), ("Survived", 2, "Arithmetic")
    write_file(package, "kept-and-changed.json", json.dumps(make_result(kept, changed)))
    # pnpm as Stryker 10.1.1 behaves: the json reporter writes the whole incremental report, and clear-text, on by the
    # config unless --reporters leaves it out, prints every unkilled mutant of it
    pnpm = write_file(
        package,
        "bin/pnpm",
        "#!/bin/sh\n"
        "mkdir -p reports/mutation && cp kept-and-changed.json reports/mutation/mutation.json\n"
        'case "$*" in *"--reporters progress,json"*) ;; *) echo "[NoCoverage] src/money.ts:1:7" ;; esac\n',
    )
    pnpm.chmod(0o755)
    done = subprocess.run(
        [sys.executable, guard.__file__, "stryker.config.json"],
        cwd=package,
        env={**os.environ, "PATH": f"{pnpm.parent}{os.pathsep}{os.environ['PATH']}"},
        check=False,
    )
    said = capfd.readouterr()
    named = [line for line in (said.out + said.err).splitlines() if "src/money.ts:" in line]
    assert (done.returncode, named) == (1, ["src/money.ts:2:7 Arithmetic Survived, replaced by { }"])


ONLY_THE_SECOND_LINE = (["src/money.ts:2:7 Arithmetic Survived, replaced by { }"], ["src/money.ts:2-2"])


def named_and_mutated(
    package: Path, monkeypatch: pytest.MonkeyPatch, *earlier: tuple[str, int, str]
) -> tuple[list[str], list[str]]:
    """What the check names and the ranges it mutates, with a survivor on the second line beside the earlier ones."""
    found, calls = run_on_change(package, monkeypatch, *earlier, ("Survived", 2, "Arithmetic"))
    return found, [call[2] for call in calls]


def test_a_line_main_changed_after_the_copy_left_it_is_not_this_change_s(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    origin = tmp_path / "origin"
    write_file(origin, "src/money.ts", "export const a = 7;\n")
    run_git(origin, "commit", "-q", "-a", "-m", "main moves on")
    run_git(package, "fetch", "-q")
    assert named_and_mutated(package, monkeypatch, ("Survived", 1, "StringLiteral")) == ONLY_THE_SECOND_LINE


def test_a_line_committed_but_not_yet_on_main_is_still_this_change_s(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    run_git(package, "commit", "-q", "-a", "-m", "not pushed")
    assert named_and_mutated(package, monkeypatch) == ONLY_THE_SECOND_LINE


def test_a_command_runner_runs_every_changed_mutant_again_since_it_cannot_tell_which_tests_changed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path, runner="command")
    assert run_on_change(package, monkeypatch) == (
        [],
        [["stryker.config.json", "--mutate", "src/money.ts:2-2", "--allowEmpty", "--reporters", "progress,json"]],
    )


@pytest.mark.parametrize("setting", [("diff.noprefix", "true"), ("diff.mnemonicPrefix", "true")])
def test_a_person_s_diff_prefixes_do_not_hide_a_changed_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, setting: tuple[str, str]
) -> None:
    package = make_package(tmp_path)
    run_git(package, "config", *setting)
    found, calls = run_on_change(package, monkeypatch)
    assert (found, [call[2] for call in calls]) == ([], ["src/money.ts:2-2"])


def test_a_run_that_fails_without_a_report_fails_rather_than_passing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    write_file(package, "src/fresh.ts", "export const c = 3;\n")
    monkeypatch.chdir(package)

    def broken(_args: list[str]) -> int:
        """Stryker that stops with an error before writing its report."""
        return 1

    monkeypatch.setattr(guard, "stryker", broken)
    assert guard.main(["stryker.config.json"]) == 1
    assert guard.check(Path("stryker.config.json")) == [
        "stryker.config.json: Stryker wrote no report at reports/mutation/mutation.json"
    ]


def test_a_change_of_types_only_has_no_mutant_and_passes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_package(tmp_path)
    write_file(package, "src/fresh.ts", "export type C = 'a' | 'b';\n")
    monkeypatch.chdir(package)
    calls: list[list[str]] = []

    def empty(args: list[str]) -> int:
        """Stryker that finds no mutant, runs no test and, told --allowEmpty, ends well with no report."""
        calls.append(args)
        return 0

    monkeypatch.setattr(guard, "stryker", empty)
    assert (guard.check(Path("stryker.config.json")), "--allowEmpty" in calls[0]) == ([], True)
