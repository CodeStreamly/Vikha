"""What a command hides from a plain reading: braces bash spells out, and git's own list of its subcommands."""

from __future__ import annotations

import pytest
import shell_git
import shell_hidden


def test_braces_are_spelled_out_as_bash_does_and_a_range_is_not() -> None:
    assert shell_hidden.spelled("a.{sh,x}") == ["a.sh", "a.x"]
    assert shell_hidden.spelled("{a,b}/{c,d}") == ["a/c", "a/d", "b/c", "b/d"]
    assert shell_hidden.spelled("plain") == ["plain"]
    assert shell_hidden.spelled("a{x}") == ["a{x}"]
    assert shell_hidden.spelled("{a,b}.{1..2}") is None
    assert shell_hidden.spelled("{a,b,{c}}") == ["a", "b", "{c}"]  # a group with no comma inside one with commas
    assert shell_hidden.spelled("{a,{b}c}") == ["a", "{b}c"]
    assert shell_hidden.spelled("{{a,b},c}") == ["a", "b", "c"]
    assert shell_hidden.spelled("x}{a,b}") == ["x}a", "x}b"]


def test_without_git_no_subcommand_is_known(monkeypatch: pytest.MonkeyPatch) -> None:
    def nowhere(name: str) -> None:
        assert name == "git"

    monkeypatch.setattr("shutil.which", nowhere)
    assert shell_git.git_builtins() == frozenset()
    assert "checkout" in shell_git.GIT_BUILTINS
