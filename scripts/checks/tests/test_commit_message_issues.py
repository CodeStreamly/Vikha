# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A feat or perf commit, and a fix whose scope is an issue, names that issue in a footer line; a defect fixed on the
spot, other types and pull request titles need none."""

from __future__ import annotations

import subprocess
import sys

import commit_message as cm
import issue_footer
import pytest
from repo import ROOT

HEADER = "feat(VK-50): a feature commit names its board issue"


@pytest.mark.parametrize(
    "message",
    [
        f"{HEADER}\n\nRefs #52",
        "fix(VK-3): payments keep their date\n\nCloses #7",
        "perf: a faster chart\n\nThe body.\n\nFixes #12",
        "feat(VK-8)!: sign-in\n\nResolves #9\nBREAKING CHANGE: set the client id.",
        "fix: a defect seen and fixed on the spot",
        "fix(chart): a defect seen and fixed on the spot",
        "docs: a new readme",
        "chore(deps): newer prettier",
        "Merge branch 'worktree-99-one-address'",
    ],
)
def test_a_commit_that_names_its_issue_or_needs_none_passes(message: str) -> None:
    assert cm.verdict(message, None) is None  # the message alone: a breaking one's upgrade file is in its diff


@pytest.mark.parametrize(
    "message",
    [
        HEADER,
        f"{HEADER}\n\nRefs #abc",
        f"{HEADER}\n\nRefs 52",
        f"{HEADER}\n\nSee Refs #52 in the text",
        "fix(#3): payments keep their date\n\nThe body only.",
        "fix(#3)!: payments keep their date",
        "feat(VK-50): names #52 in the first line only",
        "perf: a faster chart\n\nRefs #",
    ],
)
def test_a_feature_commit_without_its_issue_is_refused_with_the_shape_to_write(message: str) -> None:
    reason = cm.verdict(message, "")
    assert reason is not None
    assert "`Refs VH-<n>`" in reason
    assert "`Closes VH-<n>`" in reason


def test_a_pull_request_title_needs_no_issue_footer() -> None:
    assert cm.main(["title", HEADER]) == 0


def test_the_footer_is_read_from_the_lines_git_keeps() -> None:
    assert issue_footer.issue_problems(["fix(#7): a date", "", "Closes #7"]) == []
    assert issue_footer.issue_problems(["docs: a readme"]) == []
    assert issue_footer.issue_problems(["fix(#7)!: a date", "", "Closes #7 and more"]) == [issue_footer.HINT]
    assert issue_footer.issue_problems([]) == []


def test_it_runs_as_a_script_on_a_title() -> None:
    done = subprocess.run(
        [sys.executable, str(ROOT / "scripts/checks/commit_message.py"), "title", "wip"],
        capture_output=True,
        text=True,
        check=False,
        cwd=ROOT,
    )
    assert done.returncode == 1
    assert "is not `<type>(<scope>): <subject>`" in done.stderr
