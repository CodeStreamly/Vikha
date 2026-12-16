# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The designer's clone is brought up to its origin by one command, and only a clone of the design repository is."""

from __future__ import annotations

from pathlib import Path

import design_pull
import pytest
from gitrepo import new_repo, run_git, write_file


def origin_and_clone(tmp_path: Path, name: str = "Vikha-design.git") -> tuple[Path, Path]:
    """A repository standing for the design repository on GitHub, and a clone of it as the owner's Mac holds it."""
    work = new_repo(tmp_path / "work")
    origin = tmp_path / name
    run_git(tmp_path, "clone", "-q", "--bare", str(work), str(origin))
    clone = tmp_path / "Vikha-Design"
    run_git(tmp_path, "clone", "-q", str(origin), str(clone))
    return origin, clone


def push_commit(origin: Path, branch: str, text: str) -> str:
    """A commit made in another clone beside the origin and pushed to the origin's branch; its hash."""
    other = origin.parent / f"other-{branch.replace('/', '-')}"
    if not other.exists():
        run_git(origin.parent, "clone", "-q", str(origin), str(other))
        run_git(other, "checkout", "-q", "-B", branch)
    write_file(other, "bundle.js", text)
    run_git(other, "add", "--all")
    run_git(other, "commit", "-q", "-m", text)
    run_git(other, "push", "-q", "origin", branch)
    return run_git(other, "rev-parse", "HEAD")


def test_the_clone_takes_what_the_origin_gained(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "main", "new version")
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "HEAD") == head
    assert (clone / "bundle.js").read_text() == "new version"
    assert f"at {head[:12]}" in capsys.readouterr().out


def test_a_branch_the_designer_has_not_merged_yet_is_fetched_too(tmp_path: Path) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "claude/thread", "on a branch")
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "origin/claude/thread") == head


def test_a_clone_already_current_is_left_as_it_is(tmp_path: Path) -> None:
    _, clone = origin_and_clone(tmp_path)
    before = run_git(clone, "rev-parse", "HEAD")
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "HEAD") == before


def test_a_missing_clone_is_refused_with_its_path(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert design_pull.pull(tmp_path / "nowhere") == 1
    assert f"no clone of the design repository at {tmp_path / 'nowhere'}" in capsys.readouterr().err


def test_a_clone_of_another_repository_is_not_touched(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path, "something-else.git")
    before = run_git(clone, "rev-parse", "HEAD")
    push_commit(origin, "main", "not design")
    assert design_pull.pull(clone) == 1
    assert run_git(clone, "rev-parse", "HEAD") == before
    assert "is not the design repository" in capsys.readouterr().err


def test_a_clone_with_its_own_commit_is_not_merged(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    push_commit(origin, "main", "theirs")
    write_file(clone, "local.txt", "mine")
    run_git(clone, "add", "--all")
    run_git(clone, "commit", "-q", "-m", "mine")
    mine = run_git(clone, "rev-parse", "HEAD")
    assert design_pull.pull(clone) == 1
    assert run_git(clone, "rev-parse", "HEAD") == mine
    assert "design pull: git pull --ff-only failed" in capsys.readouterr().err


def test_the_clone_is_found_where_the_environment_says(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "main", "from main()")
    monkeypatch.setenv("VIKHA_DESIGN_CLONE", str(clone))
    assert design_pull.main() == 0
    assert run_git(clone, "rev-parse", "HEAD") == head


def test_the_clone_defaults_to_the_folder_the_rules_name(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VIKHA_DESIGN_CLONE", raising=False)
    assert design_pull.clone_path() == Path.home() / "Projects/CodeStreamly/Vikha-Design"
