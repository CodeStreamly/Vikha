# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which here-document of a command the commit-message hook reads as the message (VK-63 point 20)."""

from __future__ import annotations

import commit_message as cm
import pytest

GOOD = "fix(VK-63): a heredoc after the commit is not its message"


def test_a_heredoc_after_the_commit_has_ended_is_not_its_message() -> None:
    command = f"git commit -m '{GOOD}' && cat >> expected.txt <<'EOF'\na test row\nEOF"
    assert cm.message_in(command) == GOOD


def test_a_heredoc_after_a_semicolon_is_not_the_message_either() -> None:
    command = f"git commit -m '{GOOD}'; tee x <<EOF\nnot a header\nEOF"
    assert cm.message_in(command) == GOOD


def test_the_stdin_heredoc_of_the_commit_is_its_message() -> None:
    command = f"git commit -q -F - <<'EOF'\n{GOOD}\n\nthe owner's yes\nEOF"
    assert cm.message_in(command) == f"{GOOD}\n\nthe owner's yes"


def test_a_heredoc_inside_the_message_substitution_is_its_message() -> None:
    command = f"git commit -m \"$(cat <<'EOF'\n{GOOD}\nEOF\n)\" && cat x"
    assert cm.message_in(command) == GOOD


@pytest.mark.parametrize(
    "command",
    [
        "git commit -F - 2>&1 <<'EOF'\nBad message\nEOF",
        "git commit -F - &>/dev/null <<'EOF'\nBad message\nEOF",
        "git commit -F - >&2 <<'EOF'\nBad message\nEOF",
        "git commit --file=- 2>&1 <<'EOF'\nBad message\nEOF",
    ],
)
def test_the_ampersand_of_a_redirect_does_not_end_the_commit(command: str) -> None:  # guard review of VK-63
    assert cm.message_in(command) == "Bad message"


@pytest.mark.parametrize(
    "command",
    [
        "git commit $(:;) -m 'Bad message'",
        "git commit $(true &) -m 'Bad message'",
        "git commit -F - $(:;) <<'EOF'\nBad message\nEOF",
        "git commit -F $(echo - | cat) <<'EOF'\nBad message\nEOF",
    ],
)
def test_a_separator_inside_a_substitution_does_not_end_the_commit(command: str) -> None:  # guard review, round 2
    assert cm.message_in(command) == "Bad message"


def test_a_bad_stdin_heredoc_message_is_still_judged() -> None:
    command = "git commit -F - <<'EOF'\nBad message\nEOF"
    assert cm.message_in(command) == "Bad message"
