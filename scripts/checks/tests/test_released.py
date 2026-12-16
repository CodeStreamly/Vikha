# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The version that first carried each issue: the first release tag whose commits include the one that closed it."""

from __future__ import annotations

from pathlib import Path

import released
from gitrepo import new_repo, run_git


def commit(repo: Path, message: str) -> None:
    run_git(repo, "commit", "-q", "--allow-empty", "-m", message)


def test_each_closed_issue_takes_the_first_release_that_carried_it(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    commit(repo, "feat(#3): one\n\nCloses #3")
    run_git(repo, "tag", "vikha-v0.1.0")
    commit(repo, "feat(#4): two\n\nRefs #4")
    commit(repo, "fix(#5): three\n\nFixes #5\nCloses #4")
    run_git(repo, "tag", "vikha-v0.2.0")
    commit(repo, "fix(#3): again\n\nCloses #3")
    run_git(repo, "tag", "vikha-v0.10.0")
    commit(repo, "feat(#6): not released yet\n\nCloses #6")
    assert released.versions(repo) == {3: "0.1.0", 5: "0.2.0", 4: "0.2.0"}


def test_a_repository_with_no_release_carries_nothing(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    commit(repo, "feat(#3): one\n\nCloses #3")
    assert released.versions(repo) == {}
