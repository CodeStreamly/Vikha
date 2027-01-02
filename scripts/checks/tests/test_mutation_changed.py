# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Mutation on changed lines, run on a change: a survivor fails the stage; only the report this run wrote is read."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

import mutation_changed as guard
import pytest
import stryker_run
from gitrepo import run_git, write_file
from mutation_pieces import Pace
from parsing import parse_json
from programs import held_inside
from stryker_run import Mutant, Report, Said
from stryker_stand_in import CONFIG, make_location, make_package


def make_result(*mutants: tuple[str, int, str]) -> Report:
    """A Stryker report of src/money.ts with these mutants, each from column 7: status, line and mutator."""
    found: list[Mutant] = [
        {"status": status, "mutatorName": mutator, "replacement": "{\n  }", "location": make_location(line)}
        for status, line, mutator in mutants
    ]
    return {"files": {"src/money.ts": {"mutants": found}}}


def test_a_change_with_nothing_to_mutate_passes_without_running_stryker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    monkeypatch.chdir(package)
    calls: list[list[str]] = []
    monkeypatch.setattr(stryker_run, "stryker", calls.append)
    assert (guard.main(["stryker.config.json"]), calls) == (0, [])


def reporting(package: Path, monkeypatch: pytest.MonkeyPatch, report: Report) -> list[list[str]]:
    """Stand in the package with a Stryker that writes this report; the calls it gets, as they come."""
    monkeypatch.chdir(package)
    calls: list[list[str]] = []

    def stryker(args: list[str]) -> Said:
        calls.append(args)
        write_file(package, "reports/mutation/mutation.json", json.dumps(report))
        return Said(0, 1)

    monkeypatch.setattr(stryker_run, "stryker", stryker)
    return calls


def run_on_change(
    package: Path, monkeypatch: pytest.MonkeyPatch, *mutants: tuple[str, int, str]
) -> tuple[list[str] | None, list[list[str]]]:
    """What the check finds when src/money.ts gains a second line and Stryker reports these mutants, and its calls."""
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    calls = reporting(package, monkeypatch, make_result(*mutants))
    return guard.check(Path(CONFIG), Pace(), guard.Asked()), calls


def test_a_survivor_on_a_changed_line_fails_and_stryker_mutates_only_that_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    kept = ("Survived", 1, "StringLiteral")  # out of this change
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
                "--concurrency",
                "6",
                "--timeoutMS",
                "60000",
            ]
        ],
    )


def make_kept(*statuses: str) -> dict[str, object]:
    """An incremental report as Stryker writes it, more in it at every level than the check reads."""
    span = {"start": {"line": 1, "column": 7}, "end": {"line": 1, "column": 9}}
    mutants = [
        {"id": status, "status": status, "mutatorName": "StringLiteral", "location": span, "static": True}
        for status in statuses
    ]
    tests = {"test/money.test.ts": {"tests": [{"id": "0", "name": "adds"}]}}
    source = {"language": "typescript", "source": "export const a = 1;", "mutants": mutants}
    return {"schemaVersion": "1.0", "files": {"src/money.ts": source}, "testFiles": tests}


def test_what_an_earlier_run_failed_on_is_tried_again_and_the_rest_of_its_report_is_kept(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    earlier = "reports/mutation/stryker-changed-stryker.config.json"
    write_file(package, earlier, json.dumps(make_kept("NoCoverage", "Killed", "Survived", "Ignored")))
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    calls = reporting(package, monkeypatch, make_result())
    guard.main(["--whole", CONFIG])
    assert calls[0][-3:] == ["--incremental", "--incrementalFile", earlier]
    assert parse_json((package / earlier).read_text()) == make_kept("Killed", "Ignored")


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
) -> tuple[list[str] | None, list[str]]:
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


@pytest.mark.parametrize("setting", [("diff.noprefix", "true"), ("diff.mnemonicPrefix", "true")])
def test_a_person_s_diff_prefixes_do_not_hide_a_changed_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, setting: tuple[str, str]
) -> None:
    package = make_package(tmp_path)
    run_git(package, "config", *setting)
    found, calls = run_on_change(package, monkeypatch)
    assert (found, [call[2] for call in calls]) == ([], ["src/money.ts:2-2"])


def silent(monkeypatch: pytest.MonkeyPatch, said: Said) -> None:
    """A Stryker that writes no report and ends so."""

    def stryker(_args: list[str]) -> Said:
        return said

    monkeypatch.setattr(stryker_run, "stryker", stryker)


@pytest.mark.parametrize(
    "case",
    [
        (Said(1, 0), ["stryker.config.json: Stryker wrote no report and ended with 1"]),
        (Said(0, 2), ["stryker.config.json: no test runs any of the 2 mutants"]),
        (Said(0, 0), []),
    ],
)
def test_a_whole_run_without_a_report_passes_only_where_there_was_no_mutant_to_make(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, case: tuple[Said, list[str]]
) -> None:
    said, found = case
    package = make_package(tmp_path)
    write_file(package, "src/fresh.ts", "export const c = 3;\n")
    monkeypatch.chdir(package)
    silent(monkeypatch, said)
    assert guard.check(Path(CONFIG), Pace(), guard.Asked(whole=True)) == found


def test_a_report_written_while_the_clock_reads_ahead_of_the_file_system_is_still_this_run_s(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    ahead = time.time() + 60  # a file system stamps a file a tick behind the clock; a minute makes it certain
    monkeypatch.setattr(time, "time", lambda: ahead)
    assert named_and_mutated(package, monkeypatch) == ONLY_THE_SECOND_LINE


def test_a_report_an_earlier_run_left_is_not_read_when_this_run_writes_none(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    earlier = make_result(("Survived", 2, "Arithmetic"))
    write_file(package, "reports/mutation/mutation.json", json.dumps(earlier))
    monkeypatch.chdir(package)
    silent(monkeypatch, Said(0, 0))
    assert guard.check(Path(CONFIG), Pace(), guard.Asked()) == []


def test_a_change_of_types_only_has_no_mutant_and_passes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_package(tmp_path)
    write_file(package, "src/fresh.ts", "export type C = 'a' | 'b';\n")
    monkeypatch.chdir(package)
    calls: list[list[str]] = []

    def empty(args: list[str]) -> Said:
        """Stryker that finds no mutant, runs no test and, told --allowEmpty, ends well with no report."""
        calls.append(args)
        return Said(0, 0)

    monkeypatch.setattr(stryker_run, "stryker", empty)
    assert (guard.check(Path(CONFIG), Pace(), guard.Asked()), "--allowEmpty" in calls[0]) == ([], True)


def test_the_changed_lines_are_read_without_looking_into_another_repository_the_package_holds(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path)
    ran = held_inside(package, tmp_path)
    assert (named_and_mutated(package, monkeypatch), ran.exists()) == (ONLY_THE_SECOND_LINE, False)
