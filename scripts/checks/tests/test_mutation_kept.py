# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commit a green run of the long check came to: when it moves, and when it stays where it was."""

from __future__ import annotations

from pathlib import Path

import mutation_kept as guard
import pytest
from gitrepo import new_repo, run_git, write_file

PAGE, LINT, SERVER = "page/stryker.config.json", "page/stryker.lint.config.json", "server/stryker.config.json"
RECORD = ".git/mutation-green"
OLD = "1" * 40


def make_repository(tmp_path: Path) -> Path:
    """A repository with two packages, whose record holds an earlier commit for each and none for the page's lint."""
    made = new_repo(tmp_path / "app")
    for file in ("page/src/plan.ts", "server/src/money.ts"):
        write_file(made, file, "a\n")
    run_git(made, "add", "--all")
    run_git(made, "commit", "-q", "-m", "packages")
    first = run_git(made, "rev-parse", "HEAD~1")
    write_file(made, RECORD, f"{first} {PAGE}\n{first} {SERVER}\n")
    return made


def head(repo: Path, at: str = "HEAD") -> str:
    """A commit's whole name."""
    return run_git(repo, "rev-parse", at)


def kept(repo: Path) -> dict[str, str]:
    """The record as it stands, a config to its commit."""
    lines = (repo / RECORD).read_text().splitlines()
    return {config: commit for commit, config in (line.split(" ") for line in lines)}


def test_ac2_a_green_run_moves_the_commit_of_each_config_of_its_package_and_of_no_other(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = make_repository(tmp_path)
    write_file(repo, "server/src/money.ts", "not committed\n")
    monkeypatch.setattr(guard, "ROOT", repo)
    assert guard.main([head(repo), "page", "stryker.config.json stryker.lint.config.json"]) == 0
    assert kept(repo) == {PAGE: head(repo), LINT: head(repo), SERVER: head(repo, "HEAD~1")}
    said = [f"{config}: the long check came to {head(repo)[:12]}" for config in (PAGE, LINT)]
    assert capsys.readouterr().out.splitlines() == said


@pytest.mark.parametrize("file", ["page/src/plan.ts", "page/src/fresh.ts"])
def test_with_a_change_of_the_package_not_committed_yet_the_commit_stays(tmp_path: Path, file: str) -> None:
    repo = make_repository(tmp_path)
    before = kept(repo)
    write_file(repo, file, "b\n")
    said = guard.keep(repo, head(repo), [PAGE])
    assert (kept(repo), said) == (before, [f"page holds changes {head(repo)[:12]} does not: the kept commits stay"])


def test_a_commit_made_while_the_run_went_on_is_not_what_was_looked_at(tmp_path: Path) -> None:
    repo = make_repository(tmp_path)
    before, came = kept(repo), head(repo)
    write_file(repo, "page/src/plan.ts", "b\n")
    run_git(repo, "commit", "-q", "-a", "-m", "meanwhile")
    guard.keep(repo, came, [PAGE])
    assert kept(repo) == before


def test_a_commit_that_is_not_on_main_moves_nothing_until_it_is(tmp_path: Path) -> None:
    repo = make_repository(tmp_path)
    copy, before = tmp_path / "copy", kept(repo)
    run_git(repo, "worktree", "add", "-q", "-b", "a-task", str(copy))
    run_git(copy, "commit", "-q", "--allow-empty", "-m", "a task")
    said = guard.keep(copy, head(copy), [PAGE])
    assert (kept(repo), said) == (before, [f"{head(copy)[:12]} is not on main: the kept commits stay"])
    run_git(repo, "merge", "-q", "--ff-only", "a-task")
    guard.keep(copy, head(copy), [PAGE])
    assert kept(repo) == {**before, PAGE: head(copy)}


def test_what_another_copy_came_to_is_never_taken_back(tmp_path: Path) -> None:
    repo = make_repository(tmp_path)
    came = head(repo)
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "further")
    guard.keep(repo, head(repo), [PAGE])
    said = guard.keep(repo, came, [PAGE, LINT])
    assert kept(repo) == {PAGE: head(repo), LINT: came, SERVER: head(repo, "HEAD~2")}
    assert said[0] == f"{PAGE}: the long check came to {head(repo)[:12]} before, which is further"


def test_a_kept_commit_main_no_longer_holds_gives_way(tmp_path: Path) -> None:
    repo = make_repository(tmp_path)
    write_file(repo, RECORD, f"{OLD} {PAGE}\n")
    guard.keep(repo, head(repo), [PAGE])
    assert kept(repo) == {PAGE: head(repo)}


def test_a_record_that_cannot_be_read_is_left_as_it_is_and_named(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = make_repository(tmp_path)
    write_file(repo, RECORD, "{}\n")
    monkeypatch.setattr(guard, "ROOT", repo)
    code = guard.main([head(repo), "page", "stryker.config.json"])
    said = f"mutation: the kept commits stay: {repo / RECORD}: line 1 is no commit and config\n"
    assert (code, (repo / RECORD).read_text(), capsys.readouterr().out) == (1, "{}\n", said)


def test_a_folder_that_is_no_copy_of_a_repository_is_told_and_moves_nothing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(guard, "ROOT", tmp_path)
    assert guard.main([OLD, "page", "stryker.config.json"]) == 1
    assert "mutation: the kept commits stay: " in capsys.readouterr().out


def test_called_without_a_commit_a_folder_and_its_configs_it_says_how(capsys: pytest.CaptureFixture[str]) -> None:
    assert (guard.main([]), "mutation_kept.py <commit> <folder>" in capsys.readouterr().err) == (2, True)
