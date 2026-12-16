# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The issues a pushed range of commits closes: each `Closes`, `Fixes` or `Resolves #<n>` footer, with its commit."""

from __future__ import annotations

from pathlib import Path

import closed_issues
import pytest
from gitrepo import new_repo, run_git


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("feat(#7): a feature\n\nCloses #7", [7]),
        ("fix(#3): a fix\n\nThe body.\n\nFixes #3\nResolves #12", [3, 12]),
        ("build(#110): node 26\n\nCloses #110\n\nCo-Authored-By: Someone <a@acme.example>", [110]),
        ("feat(#7): the work goes on\n\nRefs #7", []),
        ("docs: names #9 in the text, and Closes #9 inside a line", []),
        ("chore: nothing to close", []),
    ],
)
def test_the_issues_a_message_closes_are_its_closing_footers(message: str, expected: list[int]) -> None:
    assert closed_issues.closed_by(message) == expected


def test_a_pushed_range_names_each_closed_issue_with_the_commit_that_closes_it(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    base = run_git(repo, "rev-parse", "HEAD")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "feat(#4): a start\n\nRefs #4")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "feat(#4): the end\n\nCloses #4\nFixes #5")
    head = run_git(repo, "rev-parse", "HEAD")
    assert closed_issues.closed_in(base, "HEAD", repo) == [(4, head), (5, head)]


def test_a_push_with_no_earlier_commit_closes_what_the_head_names(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "fix(#8): the fix\n\nCloses #8")
    head = run_git(repo, "rev-parse", "HEAD")
    zero = "0" * 40
    assert closed_issues.closed_in(zero, "HEAD", repo) == [(8, head)]


def test_main_prints_one_issue_and_commit_a_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = new_repo(tmp_path / "repo")
    base = run_git(repo, "rev-parse", "HEAD")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "fix(#2): a fix\n\nCloses #2")
    head = run_git(repo, "rev-parse", "HEAD")
    monkeypatch.chdir(repo)
    assert closed_issues.main([base, "HEAD"]) == 0
    assert capsys.readouterr().out == f"2 {head}\n"


def test_main_without_a_range_says_how_to_call_it(capsys: pytest.CaptureFixture[str]) -> None:
    assert closed_issues.main([]) == 2
    assert "closed_issues.py <base> <head>" in capsys.readouterr().err
