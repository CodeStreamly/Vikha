# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A mutation run by pieces where something is not as usual: a file no test reads, a run that breaks, a mutant that
does not come back, a runner that names no tests; no case of them passes as green."""

from __future__ import annotations

import os
from pathlib import Path

import mutation_changed as guard
import mutation_pieces
import pytest
from gitrepo import run_git, write_file
from mutation_tests import Suite
from stryker_stand_in import CONFIG, Made, Stryker, make_package, standing
from test_mutation_pieces import BOTH, FAR, MONEY, NEAR, OWN, RIGHTS, asked, by_turns, make_change

BOOK = "reports/mutation/pieces-stryker.config.json"


def first_entries(stryker: Stryker) -> list[str]:
    """What each run of Stryker was given to mutate."""
    return [call["--mutate"] for call in stryker.calls]


def test_a_changed_file_no_test_reads_fails_beside_one_that_is_tested(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    package = make_change(tmp_path)
    for test in package.glob("test/*.test.ts"):
        test.write_text(f"import '../{MONEY}';\n")
    standing(monkeypatch, package, Made(MONEY, 2, OWN, OWN), Made(RIGHTS, 1), Made(RIGHTS, 2))
    monkeypatch.setattr(mutation_pieces, "PIECE", 0)  # one file a piece
    assert (guard.main([CONFIG]), capsys.readouterr().err) == (3, "src/rights.ts: no test runs its 2 mutants\n")


def test_how_many_mutants_there_are_is_read_from_what_stryker_says(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    package = make_change(tmp_path)
    line = "12:00:00 (7) INFO Instrumenter Instrumented 1 source file(s) with 12 mutant(s)"
    pnpm = write_file(tmp_path, "bin/pnpm", f"#!/bin/sh\necho '{line}' >&2\necho 'no tests were found'\n")
    pnpm.chmod(0o755)
    monkeypatch.setenv("PATH", f"{pnpm.parent}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.chdir(package)
    monkeypatch.setattr(mutation_pieces, "PIECE", 0)
    code, said = guard.main([CONFIG]), capfd.readouterr()
    assert (code, line in said.out) == (3, True)
    assert said.err.splitlines() == [f"{file}: no test runs its 12 mutants" for file in (MONEY, RIGHTS)]


def test_a_file_of_types_only_that_no_test_reads_passes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_package(tmp_path)
    write_file(package, RIGHTS, "export type C = 'a' | 'b';\n")
    stryker = standing(monkeypatch, package)
    assert (guard.main([CONFIG]), first_entries(stryker)) == (0, [RIGHTS])


def test_a_piece_that_breaks_fails_the_run_and_alone_is_run_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), Made(MONEY, 2, OWN, OWN), Made(MONEY, 3, NEAR, NEAR))
    stryker.breaks_at = 2
    first = guard.main([CONFIG])
    assert (first, capsys.readouterr().err) == (1, "stryker.config.json: Stryker wrote no report and ended with 1\n")
    assert (guard.main([CONFIG]), stryker.calls[1:]) == (0, [stryker.calls[1]] * 2)


@pytest.mark.usefixtures("awaited")
@pytest.mark.parametrize("file", [MONEY, "src/third.ts"])
def test_an_open_mutant_that_does_not_come_back_fails_and_is_named(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, file: str
) -> None:
    """As when a later Stryker counts the columns of `--mutate` another way: with a report, and, for the file only one
    test reads, without one."""
    package = make_change(tmp_path)
    write_file(package, "src/third.ts", "x\ny\nz\n")
    write_file(package, OWN, "import '../src/money.ts';\nimport '../src/third.ts';\n")
    stryker = standing(monkeypatch, package, Made(file, 3, NEAR, NEAR))
    by_turns(monkeypatch)
    first = guard.main([CONFIG])
    stryker.mutants.clear()
    found = [guard.check(Path(CONFIG), mutation_pieces.Pace(), guard.Asked()) for _ in range(2)]
    lost = f"{file}:3:7 Arithmetic NoCoverage, replaced by {{ }}: Stryker was given it again and did not say what"
    assert (first, found) == (75, [[f"{lost} became of it"]] * 2)


def test_an_open_mutant_keeps_its_word_when_no_other_test_comes_to_its_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    package = make_change(tmp_path)
    write_file(package, "src/third.ts", "x\ny\n")
    write_file(package, OWN, "import '../src/third.ts';\n")
    stryker = standing(monkeypatch, package, Made("src/third.ts", 2, OWN))
    lives = "src/third.ts:2:7 Arithmetic Survived, replaced by { }\n"
    assert (guard.main([CONFIG]), capsys.readouterr().err) == (3, lives)
    assert [call["--testFiles"] for call in stryker.calls] == [OWN, f"{NEAR},test/zfar.test.ts"]


def test_a_big_change_is_cut_into_pieces_of_so_many_seconds(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_change(tmp_path)
    write_file(package, "src/wide.ts", "x\n" * 9)
    write_file(package, OWN, "// reads src/money.ts, src/rights.ts and src/wide.ts\n")
    stryker = standing(monkeypatch, package, *(Made(file, 2, OWN, OWN) for file in (MONEY, RIGHTS, "src/wide.ts")))
    monkeypatch.setattr(mutation_pieces, "PIECE", 15)
    monkeypatch.setattr(mutation_pieces, "ALONE", 1)
    guard.main([CONFIG])
    assert first_entries(stryker) == ["src/money.ts:2-5,src/rights.ts", "src/wide.ts"]


def test_what_is_open_everywhere_is_tried_together_once_the_change_s_own_tests_are_done(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), Made(MONEY, 2, NEAR, NEAR), Made(RIGHTS, 1, NEAR, NEAR))
    monkeypatch.setattr(mutation_pieces, "PIECE", 15)
    monkeypatch.setattr(mutation_pieces, "TESTS", 1)
    monkeypatch.setattr(mutation_pieces, "ALONE", 1)
    write_file(Path.cwd(), "src/more.ts", "x\n" * 6)
    guard.main([CONFIG])
    assert first_entries(stryker)[2:] == ["src/money.ts:2:6-2:8,src/rights.ts:1:6-1:8"]


@pytest.mark.usefixtures("awaited")
def test_files_that_tried_other_tests_share_a_piece_that_holds_a_new_one_for_each(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_change(tmp_path)
    stryker = standing(monkeypatch, package, Made(MONEY, 2), Made(RIGHTS, 1))
    by_turns(monkeypatch)
    monkeypatch.setattr(mutation_pieces, "PIECE", 0)  # one file a piece
    for late in ("test/late1.test.ts", "test/late2.test.ts"):
        guard.main([CONFIG])
        write_file(package, late, BOTH)
    monkeypatch.setattr(mutation_pieces, "PIECE", 500)
    guard.main([CONFIG])
    both = ("src/money.ts:2:6-2:8,src/rights.ts:1:6-1:8", "test/late1.test.ts,test/late2.test.ts")
    assert asked(stryker)[2:] == [both]


def test_the_tests_no_import_leads_to_go_in_the_piece_of_the_last_near_ones(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_change(tmp_path)
    write_file(package, FAR, "// reads src/money.ts by its name\n")
    run_git(package, "commit", "-q", "-m", "far", "--only", FAR)
    run_git(package, "update-ref", "refs/remotes/origin/main", "HEAD")
    stryker = standing(monkeypatch, package, Made(MONEY, 2))
    guard.main([CONFIG])
    assert [tests for _, tests in asked(stryker)] == [OWN, f"{NEAR},{FAR}"]


def test_a_book_that_cannot_be_read_is_told_of_and_started_anew(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    package = make_change(tmp_path)
    write_file(package, BOOK, '{"src/money.ts": {"key": 1}}')
    standing(monkeypatch, package, Made(MONEY, 2, OWN, OWN))
    assert (guard.main([CONFIG]), "is not a book of this check and starts anew" in capsys.readouterr().out) == (0, True)


@pytest.mark.usefixtures("awaited")
def test_a_runner_that_names_no_tests_tries_its_files_together_once_while_nothing_in_the_repository_changes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_package(tmp_path, runner="command")
    page = package / "page"
    for file, text in ((CONFIG, (package / CONFIG).read_text()), (MONEY, "x\n"), (RIGHTS, "y\n"), (OWN, BOTH)):
        write_file(page, file, text)
    stryker = standing(monkeypatch, page, Made(MONEY, 1, OWN, OWN), Made(RIGHTS, 1, OWN, OWN))
    by_turns(monkeypatch)
    rounds = [guard.main([CONFIG]) for _ in range(3)]
    assert (rounds, first_entries(stryker)) == ([0, 0, 0], [f"{MONEY},{RIGHTS}"])
    write_file(package, "elsewhere.json", "{}\n")
    guard.main([CONFIG])
    again = [f"{MONEY}:1:6-1:8,{RIGHTS}:1:6-1:8"]
    assert (first_entries(stryker)[1:], "--testFiles" in stryker.calls[0]) == (again, False)


@pytest.mark.usefixtures("awaited")
def test_the_next_config_waits_for_the_next_turn_too(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_change(tmp_path)
    write_file(package, "second.config.json", (package / CONFIG).read_text())
    standing(monkeypatch, package, Made(MONEY, 2, OWN, OWN))
    by_turns(monkeypatch)
    assert [guard.main([CONFIG, "second.config.json"]) for _ in range(2)] == [75, 0]


def test_the_tests_nearest_to_a_file_go_first_and_a_helper_counts_as_a_step(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    files = {
        MONEY: "export const a = 1;\n",
        RIGHTS: "export * from './money.ts';\n",
        "test/help.ts": "import { a } from '../src/money.ts';\n",
        "test/a.test.ts": "import './help.ts';\nimport '../src/rights.ts';\n",
        "test/b.test.ts": "const { a } = await import('../src/money.ts');\n",
        "test/c.test.ts": "import type { A } from '../src/money.ts';\nimport { z } from './other.ts';\n",
    }
    for file, text in files.items():
        write_file(tmp_path, file, text)
    monkeypatch.chdir(tmp_path)
    assert Suite([*files, "test/gone.test.ts"]).nearest([MONEY]) == ["test/b.test.ts", "test/a.test.ts"]


def test_a_test_file_that_is_gone_is_not_given_to_stryker(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Given names that match nothing Stryker runs every test there is."""
    package = make_change(tmp_path)
    (package / NEAR).unlink()
    stryker = standing(monkeypatch, package, Made(MONEY, 2))
    guard.main([CONFIG])
    assert (run_git(package, "ls-files", NEAR).strip(), [NEAR in call["--testFiles"] for call in stryker.calls]) == (
        NEAR,
        [False, False],
    )
