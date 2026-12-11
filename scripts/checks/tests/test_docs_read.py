"""The files a call writes, as the docs gate sees them, and the log of reads a compaction empties."""

from __future__ import annotations

import tempfile
from pathlib import Path

import docs_read as docs
import pytest
from parsing import Json


def test_the_files_a_call_writes_are_named_relative_to_the_repository(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    sub = root / "apps"
    sub.mkdir(parents=True)
    shell: dict[str, Json] = {"tool_name": "Bash", "cwd": str(sub), "tool_input": {"command": "cd x && echo a > b.sql"}}
    assert docs.written(shell, root) == ["apps/x/b.sql"]
    edit: dict[str, Json] = {"tool_name": "Edit", "tool_input": {"file_path": str(root / "a/m.sql")}}
    assert docs.written(edit, root) == ["a/m.sql"]
    assert docs.written({"tool_name": "Edit", "tool_input": {"file_path": "/elsewhere/m.sql"}}, root) == []
    assert docs.written({"tool_name": "Edit", "tool_input": "x"}, root) == []


def test_forget_empties_only_its_own_session_log(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(tempfile, "gettempdir", lambda: str(tmp_path))
    docs.context7({"session_id": "a", "tool_input": {"libraryId": "/x/y", "query": "locks"}}, Path())
    docs.context7({"session_id": "b"}, Path())
    docs.forget({"session_id": "a"})
    assert not docs.state("a", "context7").is_file()
    assert docs.state("b", "context7").read_text(encoding="utf-8") == " \n"
