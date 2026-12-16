# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A release is breaking when a commit since the release before it is marked so, and only then."""

from __future__ import annotations

from pathlib import Path

import pytest
import release_kind as rk
from gitrepo import new_repo, run_git


def commit(repo: Path, message: str) -> None:
    run_git(repo, "commit", "-q", "--allow-empty", "-m", message)


def released(repo: Path, tag: str) -> None:
    commit(repo, "chore: release main")
    run_git(repo, "tag", tag)


def test_a_release_with_only_plain_commits_is_plain(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    released(repo, "vikha-v0.1.0")
    commit(repo, "feat(#1): a plain feature\n\nRefs #1")
    released(repo, "vikha-v0.2.0")
    assert rk.is_breaking("vikha-v0.2.0", repo) is False


@pytest.mark.parametrize(
    "message",
    ["feat(#2)!: the old route is gone\n\nCloses #2", "fix(#3): a setting\n\nBREAKING CHANGE: set VIKHA_X first"],
)
def test_a_release_with_a_commit_marked_breaking_is_breaking(tmp_path: Path, message: str) -> None:
    repo = new_repo(tmp_path / "repo")
    released(repo, "vikha-v0.1.0")
    commit(repo, message)
    released(repo, "vikha-v0.2.0")
    assert rk.is_breaking("vikha-v0.2.0", repo) is True


def test_a_breaking_commit_of_an_earlier_release_does_not_mark_the_next(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    commit(repo, "feat(#2)!: the old route is gone\n\nCloses #2")
    released(repo, "vikha-v0.1.0")
    run_git(repo, "tag", "vikha-time-v0.1.0")
    commit(repo, "fix(#3): a small fix\n\nCloses #3")
    released(repo, "vikha-v0.2.0")
    assert rk.is_breaking("vikha-v0.1.0", repo) is True
    assert rk.is_breaking("vikha-v0.2.0", repo) is False


def test_the_command_prints_the_kind_and_explains_itself_without_a_tag(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = new_repo(tmp_path / "repo")
    released(repo, "vikha-v0.1.0")
    monkeypatch.chdir(repo)
    assert rk.main(["vikha-v0.1.0"]) == 0
    assert capsys.readouterr().out == "plain\n"
    assert rk.main([]) == 2
    assert "prints `breaking` or `plain`" in capsys.readouterr().err
