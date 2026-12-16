# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Parsing that fails out loud: the value, or an Unparsed that says why."""

from __future__ import annotations

import io
import re
from pathlib import Path

import calls
import parsing
import pytest
from parsing import Json, Unparsed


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


def test_a_multi_edit_with_junk_and_a_notebook_are_read_safely(tmp_path: Path) -> None:
    junk: dict[str, Json] = {"tool_name": "MultiEdit", "tool_input": {"file_path": "a.py", "edits": "x"}}
    found = calls.file_call(junk, tmp_path)
    assert found is not None
    assert (found.removed, found.added) == ("", "")
    assert calls.file_call({"tool_name": "Write", "tool_input": {"content": "x"}}, tmp_path) is None


def test_toml_and_typed_groups() -> None:
    assert parsing.parse_toml("a = 1\n") == {"a": 1}
    assert isinstance(parsing.parse_toml("a = "), Unparsed)
    pattern = re.compile(r"(\w)(\d)?")
    assert parsing.groups(pattern, "a1 b") == [("a", "1"), ("b", "")]
    assert parsing.firsts(re.compile(r"\d"), "a1b2") == ["1", "2"]
    assert parsing.substitute(pattern, "a1", str.upper) == "A1"
    assert parsing.count(pattern, "a b c") == 3


def test_a_pipe_is_no_terminal(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO("yes\n"))
    assert parsing.interactive() is False


def test_shell_tokens_cut_at_operators() -> None:
    assert parsing.shell_tokens("a>b;c|d") == ["a", ">", "b", ";", "c", "|", "d"]
    assert isinstance(parsing.shell_tokens("echo 'open"), Unparsed)
