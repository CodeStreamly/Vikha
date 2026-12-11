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
