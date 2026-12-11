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


def test_the_summary_is_the_last_line_that_counts(tmp_path: Path) -> None:
    assert stage_report.summary(log(tmp_path, PYTEST)) == "===== 12 passed in 0.31s ====="
    assert stage_report.summary(log(tmp_path, RUFF)) == "Found 1 error."
    assert stage_report.summary(log(tmp_path, "all good\n")) == ""
    assert stage_report.summary(tmp_path / "none.log") == ""


@pytest.mark.parametrize(
    "line",
    [
        "0 dependencies outside the catalogs",
        "107 guard files, 0 not as the owner recorded",
        "29 hooks, the table is current",
        "lint:shell: 8 scripts, every optional check on, severity style",
        "47 tasks, the roadmap is current",
        "(467 / 467) 100.00%",
        "70 entry points detected (60 manual entry, 9 package.json, 1 default index)",
        "dist: ds host.js index.html vendor | fonts: 56",
        "image: /health answered 200 with version 0.1.0 and build 84781a4",
        "ℹ tests 231",
        "Files:                         264",
        "92 files linted, 0 problems",
        "412 files given to prettier, unknown kinds skipped",
    ],
)
def test_the_counts_our_stages_print_are_summaries(tmp_path: Path, line: str) -> None:
    assert stage_report.summary(log(tmp_path, f"$ run\n{line}\ndone\n")) == line


def test_a_timing_line_after_the_count_is_no_summary(tmp_path: Path) -> None:
    vitest = "Tests  7 passed (7)\nDuration  139ms (worker 43%, import 30%, transform 15%, tests 11%)\n"
    assert stage_report.summary(log(tmp_path, vitest)) == "Tests  7 passed (7)"


def test_the_excerpt_names_the_errors_first(tmp_path: Path) -> None:
    assert stage_report.excerpt(log(tmp_path, RUFF), 1) == ["scripts/checks/x.py:3:1: F401 `os` imported but unused"]
    assert stage_report.excerpt(log(tmp_path, "one\n\ntwo\nthree\n"), 2) == ["one", "two"]


def test_the_command_prints_and_refuses_what_it_does_not_know(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = log(tmp_path, RUFF)
    assert stage_report.main(["stage_report.py", "summary", str(path)]) == 0
    assert stage_report.main(["stage_report.py", "excerpt", str(path), "2"]) == 0
    assert capsys.readouterr().out == (
        "Found 1 error.\nscripts/checks/x.py:3:1: F401 `os` imported but unused\nFound 1 error.\n"
    )
    assert stage_report.main(["stage_report.py", "excerpt", str(path), "x"]) == 2
