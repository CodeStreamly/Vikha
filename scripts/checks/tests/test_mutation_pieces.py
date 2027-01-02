# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The mutants of a change tried piece by piece (VH-920): each piece a stopping place, nothing finished done twice,
and the same answer as one run of every test gives."""

from __future__ import annotations

import os
from pathlib import Path

import mutation_changed as guard
import mutation_pieces
import pytest
from gitrepo import run_git, write_file
from stryker_stand_in import CONFIG, Made, Stryker, make_package, standing
from turn_queue import kept

OWN, NEAR, FAR = "test/own.test.ts", "test/near.test.ts", "test/zfar.test.ts"
MONEY, RIGHTS = "src/money.ts", "src/rights.ts"
BOTH = f"import '../{MONEY}';\nimport '../{RIGHTS}';\n"


def make_change(tmp_path: Path) -> Path:
    """A package whose change edits four lines of one file, adds another, and edits one of its three tests."""
    package = make_package(tmp_path)
    for test in (OWN, NEAR, FAR):
        write_file(package, test, BOTH)
    run_git(package, "add", "--all")
    run_git(package, "commit", "-q", "-m", "tests")
    run_git(package, "update-ref", "refs/remotes/origin/main", "HEAD")
    write_file(package, MONEY, "export const a = 1;\nb\nc\nd\ne\n")
    write_file(package, RIGHTS, "x\ny\n")
    write_file(package, OWN, f"{BOTH}// one more\n")
    return package


def by_turns(monkeypatch: pytest.MonkeyPatch, seconds: int = 0) -> None:
    """A run that may ask for another turn, each of its rounds this long at least."""
    monkeypatch.setenv("HEAVY_TURN_AGAIN", "75")
    monkeypatch.setattr(mutation_pieces, "ROUND", seconds)


def asked(stryker: Stryker) -> list[tuple[str, str]]:
    """What each run of Stryker was given: what to mutate, and with which tests."""
    return [(call["--mutate"], call.get("--testFiles", "")) for call in stryker.calls]


MUTANTS = (
    Made(MONEY, 2, run_by=OWN, caught_by=OWN),
    Made(MONEY, 3, run_by=f"{OWN} {FAR}", caught_by=FAR),
    Made(MONEY, 4, run_by=NEAR),
    Made(MONEY, 5),
    Made(RIGHTS, 1, is_static=True),
    Made(RIGHTS, 2, status="CompileError"),
)
FAILS = [
    "src/money.ts:4:7 Arithmetic Survived, replaced by { }",
    "src/money.ts:5:7 Arithmetic NoCoverage, replaced by { }",
]


@pytest.mark.usefixtures("awaited")
def test_ac1_it_lets_its_turn_go_after_a_piece_and_goes_on_from_there(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    by_turns(monkeypatch)
    monkeypatch.setattr(mutation_pieces, "TESTS", 1)
    rounds = [(guard.main([CONFIG]), len(stryker.calls)) for _ in range(3)]
    assert (rounds, capsys.readouterr().err.splitlines()) == ([(75, 1), (75, 2), (3, 3)], FAILS)


@pytest.mark.parametrize("other", ["", "short/000001", "000002"])
def test_it_lets_its_turn_go_only_when_another_long_run_waits_at_the_end_of_a_piece(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, other: str
) -> None:
    """With nobody else, or a short run that has its places beside it, it goes on in the same turn."""
    stryker = standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    by_turns(monkeypatch)
    monkeypatch.setenv("HEAVY_TURN", str(tmp_path / "heavy.turn"))
    tickets = tmp_path / "heavy.turn.d"
    files = [kept(tickets / "000001", b"app: the mutants, 6 of 8 places, part 2, begun 09:00, runs since 10:00")]
    if other:
        files.append(kept(tickets / other, b"app: another, waits since 10:01"))
    rounds = guard.main([CONFIG]), len(stryker.calls)
    for file in files:
        os.close(file)
    assert rounds == ((75, 1) if other == "000002" else (3, 2))


@pytest.mark.parametrize("is_awaited", [True, False])
def test_while_no_long_run_waits_more_goes_into_a_piece(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, is_awaited: bool
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    by_turns(monkeypatch, 600)
    monkeypatch.setenv("HEAVY_TURN", str(tmp_path / "heavy.turn"))
    says = b"app: another, waits since 10:00" if is_awaited else b"app: this one, runs since 10:00"
    other = kept(tmp_path / "heavy.turn.d/000002", says)
    monkeypatch.setattr(mutation_pieces, "TESTS", 1)
    monkeypatch.setattr(mutation_pieces, "PIECE", 5)
    monkeypatch.setattr(mutation_pieces, "ALONE", 2)
    guard.main([CONFIG])
    os.close(other)
    first = ["src/money.ts:2-5", "src/rights.ts"] if is_awaited else ["src/money.ts:2-5,src/rights.ts"]
    assert [files for files, tests in asked(stryker) if tests == OWN] == first
    assert ([tests for _, tests in asked(stryker)][-1] == f"{NEAR},{FAR}") is not is_awaited


@pytest.mark.usefixtures("awaited")
def test_ac2_by_turns_it_finds_what_it_finds_in_one_go_and_runs_nothing_twice(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    monkeypatch.setattr(mutation_pieces, "TESTS", 1)
    monkeypatch.setattr(mutation_pieces, "ALONE", 1)
    in_one_go = guard.main([CONFIG]), asked(stryker)
    Path("reports/mutation/pieces-stryker.config.json").unlink()
    stryker.calls.clear()
    by_turns(monkeypatch)
    last = [code for _ in range(5) if (code := guard.main([CONFIG])) != 75]
    assert ((last[0], asked(stryker)), len(set(asked(stryker)))) == (in_one_go, len(stryker.calls))


def test_the_change_s_own_tests_go_first_and_the_others_only_on_what_they_left_open(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    guard.main([CONFIG])
    left = "src/money.ts:3:6-3:8,src/money.ts:4:6-4:8,src/money.ts:5:6-5:8,src/rights.ts:1:6-1:8"
    assert asked(stryker) == [("src/money.ts:2-5,src/rights.ts", OWN), (left, f"{NEAR},{FAR}")]


@pytest.mark.usefixtures("awaited")
@pytest.mark.parametrize("case", [("75", 600), ("", 0)])
def test_before_its_time_is_up_or_with_no_turn_to_ask_for_it_runs_to_the_end(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, case: tuple[str, int]
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    code, seconds = case
    by_turns(monkeypatch, seconds)
    monkeypatch.setenv("HEAVY_TURN_AGAIN", code)
    assert (guard.main([CONFIG]), len(stryker.calls)) == (3, 2)


def test_a_run_that_ended_red_tells_the_same_again_with_no_work(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    stryker = standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    guard.main([CONFIG])
    stryker.calls.clear()
    capsys.readouterr()
    code = guard.main([CONFIG])
    said = capsys.readouterr()
    assert (code, said.err.splitlines(), stryker.calls) == (3, FAILS, [])
    assert said.out.splitlines()[1] == (
        "stryker.config.json: on the changed lines 1 CompileError, 1 Ignored, 2 Killed, 1 NoCoverage, 1 Survived"
    )


def test_a_test_written_for_what_lived_is_tried_on_it_alone(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_change(tmp_path)
    stryker = standing(monkeypatch, package, *MUTANTS)
    guard.main([CONFIG])
    stryker.calls.clear()
    new = "test/new.test.ts"
    write_file(package, new, BOTH)
    stryker.mutants[2:4] = [Made(MONEY, 4, run_by=new, caught_by=new), Made(MONEY, 5, run_by=new, caught_by=new)]
    left = "src/money.ts:4:6-4:8,src/money.ts:5:6-5:8,src/rights.ts:1:6-1:8"
    assert (guard.main([CONFIG]), asked(stryker)) == (0, [(left, new)])


@pytest.mark.parametrize("how", ["edited", "removed", "its helper edited"])
def test_what_a_test_caught_is_open_again_once_the_test_is_another(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, how: str
) -> None:
    package = make_change(tmp_path)
    write_file(package, "test/help.ts", "export const one = 1;\n")
    write_file(package, FAR, f"{BOTH}import {{ one }} from './help.ts';\n")
    stryker = standing(monkeypatch, package, Made(MONEY, 2, run_by=FAR, caught_by=FAR), Made(MONEY, 3, OWN, OWN))
    assert guard.main([CONFIG]) == 0
    stryker.mutants[0] = Made(MONEY, 2, run_by=FAR)
    if how == "removed":
        (package / FAR).unlink()
    else:
        write_file(package, FAR if how == "edited" else "test/help.ts", f"{BOTH}// weaker\n")
    stryker.calls.clear()
    assert (guard.main([CONFIG]), {call["--mutate"] for call in stryker.calls}) == (3, {"src/money.ts:2:6-2:8"})


@pytest.mark.parametrize("change", [(MONEY, "export const a = 1;\nB\nc\nd\ne\n"), (CONFIG, None)])
def test_a_source_file_or_a_config_that_changed_is_done_anew(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, change: tuple[str, str | None]
) -> None:
    package = make_change(tmp_path)
    stryker = standing(monkeypatch, package, Made(MONEY, 2, OWN, OWN), Made(RIGHTS, 1, OWN, OWN))
    assert guard.main([CONFIG]) == 0
    stryker.calls.clear()
    file, text = change
    write_file(package, file, text or f"{(package / file).read_text()}\n")
    guard.main([CONFIG])
    assert asked(stryker) == [("src/money.ts:2-5" + (",src/rights.ts" if text is None else ""), OWN)]


def test_a_mutant_met_as_its_file_loads_and_let_live_by_a_later_test_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    standing(monkeypatch, make_change(tmp_path), Made(MONEY, 2, run_by=NEAR, is_static=True))
    monkeypatch.setattr(mutation_pieces, "TESTS", 1)
    monkeypatch.setattr(mutation_pieces, "ALONE", 1)
    assert (guard.main([CONFIG]), capsys.readouterr().err) == (
        3,
        "src/money.ts:2:7 Arithmetic Survived, replaced by { }\n",
    )


def test_one_met_only_as_its_file_loads_is_asked_anew_when_the_test_that_ran_it_is_another(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_change(tmp_path)
    stryker = standing(monkeypatch, package, Made(MONEY, 2, run_by=NEAR, is_static=True))
    first = guard.main([CONFIG])
    stryker.mutants = [Made(MONEY, 2, is_static=True)]
    write_file(package, NEAR, f"{BOTH}// runs it no more\n")
    assert (first, guard.main([CONFIG])) == (3, 0)
