# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A backquote after a backslash is text to bash, outside single quotes too, so the command reader finds no command
in it; a backquote bash runs, an escaped backslash before one included, still holds its command. An array, a `$'...'`
word and a substitution in the line are rewritten so that `shlex` reads the words bash makes of them."""

from __future__ import annotations

import shlex
from pathlib import Path

import pytest
from shell_commands import commands
from shell_quotes import ansi, arrays, flattened, substituted


@pytest.mark.parametrize(
    "line",
    [
        'grep "a \\`x\\` b" scripts/quality.sh',
        "echo a \\`x\\` b",
        'printf "%s" "\\`"',
    ],
)
def test_an_escaped_backquote_holds_no_command(line: str) -> None:
    assert substituted(line) == []


@pytest.mark.parametrize(
    ("line", "held"),
    [
        ('echo "a `cp x y` b"', "cp x y"),
        ("echo \\\\`cp x y`", "cp x y"),
        ('echo "\\`" `cp x y`', "cp x y"),
    ],
)
def test_a_backquote_bash_runs_still_holds_its_command(line: str, held: str) -> None:
    assert held in substituted(line)


def test_an_escaped_backquote_inside_a_backquoted_command_still_has_its_command_judged() -> None:
    line = "echo `echo \\`cp x y\\``"
    assert ["cp", "x", "y"] in [command.words for command in commands(line, Path("/work"))]


@pytest.mark.parametrize(
    ("line", "read"),
    [
        ("f=(a 'b c') ; ls", "f=a f='b c' ; ls"),
        ("f+=(c)", "f+=c"),
        ("echo 'f=(a b)'", "echo 'f=(a b)'"),  # in quotes: text
        ("f=('guarded.py' $y)", "f=guarded.py; f=('guarded.py' $y)"),  # its plain word, then the array as it is
        ("f=(`cp x y`)", "f=x; f=(`cp x y`)"),
        ("f=()", "f=()"),
    ],
)
def test_an_array_is_read_as_one_assignment_for_each_value(line: str, read: str) -> None:
    assert arrays(line) == read


@pytest.mark.parametrize(
    ("line", "words"),
    [
        ("echo $'a\\'b' c", ["echo", "a'b", "c"]),  # shlex alone would end the word at the escaped quote
        ("$'\\x73\\163\\u0073\\cA\\n\\q'", ["sss\x01\n\\q"]),
        ("$'guarded\\0.txt'.py", ["guarded.py"]),  # bash ends the word at a NUL
        ("$'a\\U110000'", ["a${A}"]),  # past Unicode: no path holds it
        ("echo \"$'x'\" \\$'y'", ["echo", "$'x'", "$y"]),  # in other quotes, or after a backslash, it is none
    ],
)
def test_an_ansi_c_word_is_read_as_bash_decodes_it(line: str, words: list[str]) -> None:
    assert shlex.split(ansi(line)) == words


def test_an_ansi_c_word_never_closed_stays_as_it_is() -> None:
    assert ansi("echo $'a b") == "echo $'a b"


@pytest.mark.parametrize(
    ("line", "read"),
    [
        ("sh scripts/$(printf q)uality.sh", "sh scripts/${S}uality.sh"),
        ("echo '$(x)' `y` z", "echo '$(x)' ${S} z"),  # one in single quotes is text
        ("echo $(x) $(y z", "echo ${S} $(y z"),  # one never closed stays
    ],
)
def test_what_bash_expands_is_one_piece_of_its_word(line: str, read: str) -> None:
    assert flattened(line) == read


def test_a_bracket_in_quotes_or_ending_a_case_pattern_does_not_hide_the_command_after_it() -> None:
    assert "cp x y)" in substituted("echo $(echo ')'; cp x y)")[1]
    assert "cp x y" in substituted("echo $(case a in a) cp x y;; esac)")[1]
