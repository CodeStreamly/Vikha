"""Parsing that fails out loud: the value, or an Unparsed that says why."""

from __future__ import annotations

from pathlib import Path

import calls
import parsing
import pytest
from parsing import Unparsed


@pytest.mark.parametrize(
    ("text", "expected"),
    [('{"a": [1]}', {"a": [1]}), ("[1, 2", Unparsed("not JSON: Expecting ',' delimiter at 5"))],
)
def test_json(text: str, expected: object) -> None:
    assert parsing.parse_json(text) == expected


def test_shell_words_and_utf8() -> None:
    assert parsing.shell_words("git commit -m 'a b'") == ["git", "commit", "-m", "a b"]
    assert parsing.shell_words("echo 'open") == Unparsed("not shell words: No closing quotation")
    assert parsing.decode(b"ok") == "ok"
    assert parsing.decode(b"\xff") == Unparsed("not UTF-8: invalid start byte")


def test_first_time_is_once_per_session_and_key(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(calls, "ONCE", tmp_path / "once")
    one: dict[str, object] = {"session_id": "a"}
    other: dict[str, object] = {"session_id": "b"}
    assert [calls.first_time(one, "k"), calls.first_time(one, "k"), calls.first_time(other, "k")] == [True, False, True]
    assert calls.first_time({}, "k") is True


def test_a_multi_edit_with_junk_and_a_notebook_are_read_safely(tmp_path: Path) -> None:
    junk: dict[str, object] = {"tool_name": "MultiEdit", "tool_input": {"file_path": "a.py", "edits": "x"}}
    found = calls.file_call(junk, tmp_path)
    assert found is not None
    assert (found.removed, found.added) == ("", "")
    assert calls.file_call({"tool_name": "Write", "tool_input": {"content": "x"}}, tmp_path) is None
