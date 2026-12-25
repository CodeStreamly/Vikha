# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The tests' throwaway repository is made and read where asked, whatever repository the caller's git variables name."""

from __future__ import annotations

from pathlib import Path

import pytest
from gitrepo import new_repo, run_git

MADE = "2026-12-10T12:00:00+02:00"


def test_a_repository_is_made_and_read_where_asked_whatever_repository_the_caller_names(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name, told in (("GIT_DIR", "elsewhere"), ("GIT_WORK_TREE", "."), ("GIT_INDEX_FILE", "elsewhere-index")):
        monkeypatch.setenv(name, str(tmp_path / told))
    repo = new_repo(tmp_path / "repo")
    assert run_git(repo, "rev-parse", "--show-toplevel") == str(repo)
    assert run_git(repo, "ls-files") == ".gitignore\na.txt"
    assert sorted(path.name for path in tmp_path.iterdir()) == ["repo"]


def test_a_variable_that_names_no_repository_still_reaches_git(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GIT_COMMITTER_DATE", MADE)
    repo = new_repo(tmp_path / "repo")
    assert run_git(repo, "log", "-1", "--format=%cI") == MADE
