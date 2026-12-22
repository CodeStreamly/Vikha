# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A stage's log becomes a count after the stage and, when it failed, its first error lines."""

from __future__ import annotations

from pathlib import Path

import pytest
import stage_report

PYTEST = "....\n\x1b[32m===== 12 passed in 0.31s =====\x1b[0m\n"
RUFF = "scripts/checks/x.py:3:1: F401 `os` imported but unused\nFound 1 error.\n"


def log(tmp_path: Path, text: str) -> Path:
    path = tmp_path / "stage.log"
    path.write_text(text, encoding="utf-8")
    return path


def test_the_summary_says_what_was_found_and_what_was_checked(tmp_path: Path) -> None:
    assert stage_report.summary(log(tmp_path, PYTEST)) == "0 failed · 12 tests checked"
    assert stage_report.summary(log(tmp_path, RUFF)) == "1 errors"
    assert stage_report.summary(log(tmp_path, "all good\n")) == ""
    assert stage_report.summary(tmp_path / "none.log") == ""


@pytest.mark.parametrize(
    ("line", "said"),
    [
        ("0 dependencies outside the catalogs", "0 outside the catalogs"),
        ("107 guard files, 0 not as the owner recorded", "0 not as the owner recorded · 107 guard files checked"),
        ("29 hooks, the table is current", "0 stale · 29 hooks checked"),
        ("lint:shell: 8 scripts, every optional check on, severity style", "0 findings · 8 scripts checked"),
        ("(467 / 467) 100.00%", "0 untyped · 467 identifiers checked"),
        ("70 entry points detected (60 manual entry)\n✓ No issues found (0.05s)", "0 issues · 70 entry points checked"),
        ("dist: ds host.js index.html vendor | fonts: 56", "0 errors · 56 fonts checked"),
        ("ℹ tests 231", "0 failed · 231 tests checked"),
        ("Files:                         264", "0 errors · 264 files checked"),
        ("92 files linted, 0 problems", "0 problems · 92 files checked"),
        ("412 files given to prettier, unknown kinds skipped", "0 unformatted · 412 files checked"),
    ],
)
def test_the_counts_our_stages_print_are_said_in_one_form(tmp_path: Path, line: str, said: str) -> None:
    assert stage_report.summary(log(tmp_path, f"$ run\n{line}\ndone\n")) == said


def test_a_log_no_reader_knows_keeps_its_last_counting_line(tmp_path: Path) -> None:
    line = "image: /health answered 200 with version 0.1.0 and build 84781a4"
    assert stage_report.summary(log(tmp_path, f"$ run\n{line}\ndone\n")) == line


def test_a_timing_line_after_the_count_is_no_summary(tmp_path: Path) -> None:
    vitest = "Tests  7 passed (7)\nDuration  139ms (worker 43%, import 30%, transform 15%, tests 11%)\n"
    assert stage_report.summary(log(tmp_path, vitest)) == "0 failed · 7 tests checked"


def test_the_excerpt_names_the_errors_first(tmp_path: Path) -> None:
    assert stage_report.excerpt(log(tmp_path, RUFF), 1) == ["scripts/checks/x.py:3:1: F401 `os` imported but unused"]
    assert stage_report.excerpt(log(tmp_path, "one\n\ntwo\nthree\n"), 2) == ["one", "two"]


def test_a_clock_time_is_no_place_in_a_file_so_the_excerpt_starts_with_the_finding(tmp_path: Path) -> None:
    stryker = "15:05:04 (21170) INFO ProjectReader Found 28 of 432 file(s)\nsrc/money.ts:2:7 Arithmetic Survived\n"
    assert stage_report.excerpt(log(tmp_path, stryker), 1) == ["src/money.ts:2:7 Arithmetic Survived"]


def test_the_command_prints_and_refuses_what_it_does_not_know(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = log(tmp_path, RUFF)
    assert stage_report.main(["stage_report.py", "summary", str(path)]) == 0
    assert stage_report.main(["stage_report.py", "excerpt", str(path), "2"]) == 0
    assert capsys.readouterr().out == (
        "1 errors\nscripts/checks/x.py:3:1: F401 `os` imported but unused\nFound 1 error.\n"
    )
    assert stage_report.main(["stage_report.py", "excerpt", str(path), "x"]) == 2
