"""Uncommitted or unpushed work is named once before the stop."""

from __future__ import annotations

import io
import subprocess
from pathlib import Path

import git_state
import pytest
from parsing import Json


def repository(tmp_path: Path) -> Path:
    folder = tmp_path / "repo"
    folder.mkdir()
    for args in (["init", "-q"], ["config", "user.email", "dev@acme.example"], ["config", "user.name", "Dev"]):
        subprocess.run(["git", *args], cwd=folder, check=True)
    (folder / "a.txt").write_text("a", encoding="utf-8")
    subprocess.run(["git", "add", "a.txt"], cwd=folder, check=True)
    subprocess.run(["git", "commit", "-q", "-m", "a"], cwd=folder, check=True)
    return folder


def test_the_note_names_files_and_commits() -> None:
    assert git_state.note("", "") is None
    assert git_state.note("", "0") is None
    text = git_state.note(" M a\n?? b", "2") or ""
    assert text.startswith("Before stopping: 2 file(s) not committed and 2 commit(s) not pushed.")


def test_a_dirty_tree_is_named_once(tmp_path: Path) -> None:
    folder = repository(tmp_path)
    (folder / "a.txt").write_text("b", encoding="utf-8")
    event: dict[str, Json] = {"session_id": "s1"}
    first = git_state.decide(event, folder, tmp_path / "cache")
    assert "1 file(s) not committed" in (first or "")
    assert git_state.decide(event, folder, tmp_path / "cache") is None
    (folder / "c.txt").write_text("c", encoding="utf-8")
    assert "2 file(s) not committed" in (git_state.decide(event, folder, tmp_path / "cache") or "")


def test_a_clean_tree_and_a_repeated_stop_pass(tmp_path: Path) -> None:
    folder = repository(tmp_path)
    assert git_state.decide({"session_id": "s1"}, folder, tmp_path / "cache") is None
    (folder / "a.txt").write_text("b", encoding="utf-8")
    assert git_state.decide({"session_id": "s1", "stop_hook_active": True}, folder, tmp_path / "cache") is None
    assert git_state.decide({}, folder, tmp_path / "cache") is None


def test_the_hook_answers(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO('{"stop_hook_active": true}'))
    assert git_state.main(["git_state.py", "hook"]) == 0
    assert capsys.readouterr().out == ""
