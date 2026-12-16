# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commit gate reads `(`, `;` and `|` inside a closed quoted argument before a commit as text, not as a subshell
or a separator that may leave the commit in the starting folder; quotes that something runs stay read as code."""

from __future__ import annotations

import commit_gate as gate

CORE = "/work/core"
START = "<the starting folder, if the last cd failed>"


def test_a_quoted_message_with_a_bracket_keeps_the_commit_in_the_cd_folder() -> None:
    command = f'cd {CORE} && printf "%s\\n" "fix(core): a (b)" > /tmp/m && git commit -q -F /tmp/m'
    assert gate.actions(command) == [("commit", (CORE,))]


def test_a_quoted_semicolon_and_pipe_are_no_separators() -> None:
    command = f"cd {CORE} && echo 'a; b | c' > /tmp/m && git commit -q -F /tmp/m"
    assert gate.actions(command) == [("commit", (CORE,))]


def test_a_real_semicolon_still_counts_the_starting_folder() -> None:
    command = f"cd {CORE}; echo 'a (b)' > /tmp/m && git commit -q -F /tmp/m"
    assert gate.actions(command) == [("commit", (START, None, CORE))]


def test_a_quoted_text_that_eval_runs_stays_code() -> None:
    command = f'cd {CORE} && eval "cd /work/vikha (x)" && git commit -q -F /tmp/m'
    assert gate.actions(command) == [("commit", (None, CORE))]


def test_an_escaped_quote_keeps_the_raw_reading() -> None:
    command = f'cd {CORE} && echo "a\\" (b" > /tmp/m && git commit -q -F /tmp/m'
    assert gate.actions(command) == [("commit", (None, CORE))]


def test_a_quoted_cd_word_is_still_a_cd() -> None:
    command = f"cd {CORE} && 'cd' /work/vikha && echo 'x (y)' > /tmp/m && git commit -q -F /tmp/m"
    assert gate.actions(command) == [("commit", ("<this repository>",))]


def test_a_quote_glued_to_a_word_is_not_blanked() -> None:
    command = f"cd {CORE} && echo a'(b' > /tmp/m && git commit -q -F /tmp/m"
    assert gate.actions(command) == [("commit", (None, CORE))]


def test_a_quoted_cd_folder_is_still_read() -> None:
    command = f'cd "{CORE}" && echo "x (y)" > /tmp/m && git commit -q -F /tmp/m'
    assert gate.actions(command) == [("commit", (CORE,))]


# the second guard review: a quote glued into a word opens a string bash keeps open; pairing from the next quote
# blanked a real `&& cd` and `;`
def test_a_glued_quote_hides_no_cd_before_the_commit() -> None:
    command = "cd /tmp && echo a\" '\" && cd /work/vikha && git commit -m ' x'"
    assert gate.actions(command) == [("commit", ("/work/vikha",))]


def test_a_glued_quote_hides_no_semicolon() -> None:
    command = "cd /nonexistent && echo a\" '\" ; git commit -m ' x'"
    assert gate.actions(command)[0][1][0] == START
