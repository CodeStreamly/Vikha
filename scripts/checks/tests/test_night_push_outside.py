# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The night push runs outside the sandbox, so nothing a sandboxed agent writes chooses what runs or what is read."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

import commit_gate
import night_push
import night_scan
import pytest
from gitrepo import new_repo, run_git, write_file
from nights import DAY, branch_of, make_machine, own_home

NOT_GITS = "its files could not be read: its .git file is not the one git made"


@pytest.fixture(name="copies")
def main_copy_and_worktree(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    own_home(tmp_path, monkeypatch)
    return make_machine(tmp_path)


def repository_with_a_program(tmp_path: Path) -> tuple[Path, Path]:
    """Another repository whose config names a program for git to run, and the file that program leaves behind."""
    ran = tmp_path / "ran"
    tool = write_file(tmp_path, "tool.sh", f"#!/bin/sh\ntouch '{ran}'\n")
    tool.chmod(0o755)
    other = new_repo(tmp_path / "other")
    run_git(other, "config", "core.fsmonitor", str(tool))
    return other, ran


def second_line(root: Path, capsys: pytest.CaptureFixture[str]) -> str:
    """The first piece's line in the night push's report."""
    night_push.send(root, DAY)
    return capsys.readouterr().out.splitlines()[1]


def test_a_copy_whose_git_file_names_another_git_folder_is_kept_and_that_folder_s_programs_never_run(
    copies: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root, place = copies
    other, ran = repository_with_a_program(tmp_path)
    write_file(place, ".git", f"gitdir: {other}/.git\n")
    assert second_line(root, capsys) == f"kept   agent-1: {NOT_GITS}"
    assert not ran.exists()


def test_a_folder_git_is_told_is_a_copy_but_is_none_is_never_read(
    copies: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root, _ = copies
    private = write_file(tmp_path, "private/diary.txt", "mine\n").parent
    write_file(root, ".git/worktrees/agent-1/gitdir", f"{private}/.git\n")
    assert second_line(root, capsys) == f"kept   private: {NOT_GITS}"


def test_a_copy_s_own_git_folder_chooses_no_config(
    copies: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root, _ = copies
    other, ran = repository_with_a_program(tmp_path)
    write_file(root, ".git/worktrees/agent-1/commondir", f"{other}/.git\n")
    assert second_line(root, capsys).startswith("kept   agent-1: its files could not be read: ")
    assert not ran.exists()


def test_a_copy_with_another_repository_in_its_index_is_kept_since_that_one_s_files_would_not_go(
    copies: tuple[Path, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    root, place = copies
    new_repo(place / "inner")
    run_git(place, "add", "inner")
    why = "its files could not be read: its index holds another repository, whose files would not go with it"
    assert second_line(root, capsys) == f"kept   agent-1: {why}"


def test_a_piece_git_fails_on_is_named_and_does_not_stop_the_others(
    copies: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root, place = copies
    write_file(place, "notes.txt", "one\n")
    branch_of(root, "wip", {"half.txt": "half\n"})
    run_git(tmp_path, "config", "--global", "--unset", "user.email")
    run_git(tmp_path, "config", "--global", "user.useConfigOnly", "true")
    assert night_push.send(root, DAY) == 1
    lines = capsys.readouterr().out.splitlines()
    assert lines[1].startswith("kept   agent-1: git failed on it: Command ")
    assert "fatal: no email was given and auto-detection is disabled" in lines[1]
    assert lines[2] == f"sent   night/{DAY}/wip"


def test_a_copy_on_a_branch_with_no_commit_yet_is_kept_with_git_s_words(
    copies: tuple[Path, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    root, place = copies
    run_git(place, "checkout", "-q", "--orphan", "alone")
    line = second_line(root, capsys)
    assert line.startswith("kept   agent-1: its files could not be read: Command ")
    assert " exit status 128. fatal: " in line


def test_a_call_to_github_that_hangs_is_given_up(copies: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(night_push, "WAIT", 0)
    assert night_push.called(copies[0], "fetch", "origin") == (False, "GitHub did not answer within 0 s")


# An address git is given, and the same as it may be printed.
ADDRESSES = {
    "user:secret@": "***@",
    "token@": "***@",
    "user:se@cret@": "***@",
    "": "",
}


@pytest.mark.parametrize(("credential", "shown"), ADDRESSES.items())
def test_a_credential_in_an_address_git_names_is_not_told(
    copies: tuple[Path, Path], credential: str, shown: str
) -> None:
    root, _ = copies
    named = "https://{}host.invalid/a@b"
    helper = f"!echo no way into {named.format(credential)} >&2; exit 1"
    run_git(root, "config", "alias.refused", helper)
    assert night_push.called(root, "refused") == (False, f"no way into {named.format(shown)}")
    with pytest.raises(subprocess.CalledProcessError) as failed:
        commit_gate.git(root, "refused")
    told = night_scan.failure(failed.value)
    assert told.endswith(f"exit status 1. no way into {named.format(shown)}")


@pytest.mark.parametrize("argv", [["--force"], ["main"], [""]])
def test_any_argument_is_refused(argv: list[str], capsys: pytest.CaptureFixture[str]) -> None:
    assert night_push.main(argv) == 2
    assert capsys.readouterr().err == "usage: .venv/bin/python scripts/checks/night_push.py (no arguments)\n"


def test_the_command_runs_on_this_repository_with_none_of_the_caller_s_git_settings(
    copies: tuple[Path, Path], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, place = copies
    monkeypatch.setattr(night_push, "ROOT", root)
    monkeypatch.setattr(night_push, "today", lambda: DAY)
    monkeypatch.setenv("GIT_DIR", str(tmp_path / "elsewhere"))
    write_file(place, "notes.txt", "one\n")
    assert night_push.main([]) == 0
    assert run_git(tmp_path / "origin.git", "branch", "--list", "night/*") == f"night/{DAY}/agent-1"


def test_the_day_is_a_date() -> None:
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", night_push.today()) is not None
