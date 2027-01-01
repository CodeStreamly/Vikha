# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the run's report shows of a red mutation stage: the mutants nothing caught, or why the stage ended, never what
the tests of a caught mutant printed on the way."""

from __future__ import annotations

from pathlib import Path

import mutation_changed as guard
import pytest
from stage_report import excerpt, summary
from strict_mutation import under_floor
from stryker_stand_in import CONFIG, Made, standing
from test_mutation_pieces import FAILS, FAR, MONEY, MUTANTS, NEAR, OWN, RIGHTS, make_change

CAUGHT = (  # what the tests of caught mutants leave in the log, before the stage's own words
    "\x1b[32m13:25:21 (16189) INFO Instrumenter\x1b[39m Instrumented 2 source file(s) with 6 mutant(s)\n"
    " FAIL  test/own.test.ts > a payment is counted once\n"
    "AssertionError: expected 41 to be 42\n ❯ test/own.test.ts:12:8\n"
    "      Tests  1 failed | 2 passed (3)\nstdout | test/own.test.ts: 4 Killed, 2 Survived\n"
)
LOW = (
    "14:17:02 (16189) ERROR MutationTestReportHelper Final mutation score 50.00 under breaking threshold 77.5, "
    "setting exit code to 1 (failure)."
)
ENDED = f"{CONFIG}: Stryker wrote no report and ended with 1"
VERDICT = "mutation on changed lines: 1 failed (survived, run by no test, or no report)\n"
GREEN = VERDICT.replace("1", "0").strip()
UNRUN = f"{CONFIG}: no test runs any of the 6 mutants"
UNREAD = "13:25:20 (16189) FATAL ConfigReader Error while loading the config file"
HIGH = "14:17:02 (16189) INFO MutationTestReportHelper Final mutation score of 100.00 is greater than or equal to 90"


def log(tmp_path: Path, text: str) -> Path:
    path = tmp_path / "server-mutation-changed.log"
    path.write_text(text, encoding="utf-8")
    return path


def stage_log(tmp_path: Path, capsys: pytest.CaptureFixture[str], before: str = CAUGHT) -> Path:
    """The log of a mutation stage that ran just now: what Stryker passed on, then the check's own words."""
    guard.main([CONFIG])
    said = capsys.readouterr()
    return log(tmp_path, before + said.err + said.out)


def test_the_mutants_nothing_caught_come_first_and_are_counted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    standing(monkeypatch, make_change(tmp_path), *MUTANTS)
    path = stage_log(tmp_path, capsys, f"{CAUGHT}{LOW}\n")
    assert (excerpt(path, 5), summary(path)) == (FAILS, "2 not caught · 4 mutants checked")
    assert excerpt(path, 1) == FAILS[:1]


def test_a_file_whose_mutants_no_test_runs_is_named_and_they_are_counted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    package = make_change(tmp_path)
    for test in (OWN, NEAR, FAR):
        (package / test).write_text(f"import '../{MONEY}';\n")
    standing(monkeypatch, package, Made(MONEY, 2, OWN, OWN), Made(RIGHTS, 1), Made(RIGHTS, 2))
    monkeypatch.setattr("mutation_pieces.PIECE", 0)
    path = stage_log(tmp_path, capsys)
    assert excerpt(path, 5) == ["src/rights.ts: no test runs its 2 mutants"]
    assert summary(path) == "2 not caught · 3 mutants checked"


def test_a_green_run_counts_what_was_checked_whatever_the_tests_of_caught_mutants_said(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    standing(monkeypatch, make_change(tmp_path), Made(MONEY, 2, OWN, OWN))
    assert summary(stage_log(tmp_path, capsys)) == "0 not caught · 1 mutants checked"


def test_a_file_under_its_floor_is_named_with_the_places_no_test_noticed(tmp_path: Path) -> None:
    low = under_floor("src/domain/rights.ts", 8, 2)
    assert low is not None
    path = log(tmp_path, f"{CAUGHT}{low}\n{FAILS[0]}\n{FAILS[1]}\n{VERDICT}")
    assert excerpt(path, 5) == [low, *FAILS]
    assert summary(path) == "2 not caught · 6 mutants checked"


def test_a_red_first_run_says_so_and_names_the_tests_that_failed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    standing(monkeypatch, make_change(tmp_path), *MUTANTS).breaks_at = 1
    first = "13:25:40 (16189) ERROR DryRunExecutor One or more tests failed in the initial test run:"
    last = "13:25:40 (16189) ERROR Stryker There were failed tests in the initial test run."
    tests = "\tAll tests\n\t\t✔ a missing token is refused (1ms)\n✔ an error is told (1ms)\n✖ a sum is kept (2ms)\n"
    path = stage_log(tmp_path, capsys, f"{CAUGHT}{LOW}\n{first}\n{tests}{last}\n")
    assert excerpt(path, 5) == [ENDED, first, "\tAll tests", "✖ a sum is kept (2ms)", last]
    assert summary(path) == "1 failed"


@pytest.mark.parametrize(
    ("said", "shown"),
    [
        (f"{CAUGHT}{UNRUN}\n{VERDICT}", ([UNRUN], "6 not caught · 6 mutants checked")),
        (f"{UNREAD}\n{ENDED}\n{VERDICT}", ([ENDED, UNREAD], "1 failed")),
        (f"{CONFIG}: no mutant in what is mutated\n{GREEN}\n", ([GREEN], "0 not caught · 0 mutants checked")),
        (f"{CAUGHT}{HIGH}\n", ([HIGH], "0 not caught · 6 mutants checked")),
    ],
)
def test_a_run_that_ended_another_way_says_which(tmp_path: Path, said: str, shown: tuple[list[str], str]) -> None:
    path = log(tmp_path, said)
    assert (excerpt(path, len(shown[0])), summary(path)) == shown


def test_a_stage_stopped_half_way_shows_where_it_was(tmp_path: Path) -> None:
    path = log(tmp_path, f"{CAUGHT}Mutation testing 7%\nTraceback (most recent call last):\nOSError: no room\n")
    assert excerpt(path, 2) == ["Traceback (most recent call last):", "OSError: no room"]
    assert summary(path) == "1 failed"


def test_a_whole_package_s_run_says_its_score_then_the_mutants_as_our_check_names_them(tmp_path: Path) -> None:
    alive = (
        "[Survived] Arithmetic\nsrc/money.ts:4:7\n-   a + 1\n+   a - 1\n\n[NoCoverage] StringLiteral\nsrc/a.ts:1:2\n"
    )
    path = log(tmp_path, f"{CAUGHT}{alive}Ran 5.32 tests per mutant on average.\n{LOW}\n")
    named = ["src/money.ts:4:7 Arithmetic Survived", "src/a.ts:1:2 StringLiteral NoCoverage"]
    assert excerpt(path, 5) == [LOW, *named]
    assert summary(path) == "2 not caught · 6 mutants checked"


def test_a_red_test_of_the_checks_that_quotes_such_a_log_is_still_a_pytest_run(tmp_path: Path) -> None:
    path = tmp_path / "test-scripts.log"
    path.write_text(f"E   AssertionError: assert 1 == 2\n{CAUGHT}{FAILS[0]}\n{VERDICT}1 failed, 9 passed in 2.10s\n")
    assert excerpt(path, 1) == ["E   AssertionError: assert 1 == 2"]
    assert summary(path) == "1 failed · 10 tests checked"
