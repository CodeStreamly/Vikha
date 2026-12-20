# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A backquote after a backslash is text to bash, outside single quotes too, so the command reader finds no command
in it; a backquote bash runs, an escaped backslash before one included, still holds its command."""

from __future__ import annotations

from pathlib import Path

import pytest
from shell_commands import commands
from shell_quotes import substituted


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
