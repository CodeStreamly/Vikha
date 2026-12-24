# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the Claude Code hooks of this repository share: the call they judge, and how they answer it.

A hook reads one tool call as JSON on stdin (`session_id`, `tool_name`, `tool_input`, for PostToolUse also
`tool_response`) and answers on stdout: a PreToolUse deny with its reason, or context the agent reads at once. A call
that is not JSON, or not one the hook judges, passes without a word.
"""

from __future__ import annotations

import sys
from collections.abc import Callable

from parsing import Json, deny, parse_json, stdin_text

UNREADABLE = "the hook could not read this call as a JSON object, so it does not let it through: run it again"


def run(stdin: str, answer: Callable[[dict[str, Json]], str | None]) -> int:
    """Read the call, print the hook's answer when it has one; always exit 0 (the answer carries the decision).

    A call that does not read as a JSON object is an unknown form: it is refused, never let through unread.
    """
    event = parse_json(stdin)
    reply = answer(event) if isinstance(event, dict) else deny(UNREADABLE)
    if reply is not None:
        print(reply)
    return 0


def denying(decide: Callable[[dict[str, Json]], str | None]) -> Callable[[dict[str, Json]], str | None]:
    """A hook's answer from a decider that gives only the reason to refuse."""

    def answer(event: dict[str, Json]) -> str | None:
        reason = decide(event)
        return deny(reason) if reason is not None else None

    return answer


def main_of(answer: Callable[[dict[str, Json]], str | None], doc: str | None) -> Callable[[list[str]], int]:
    """The `main` of a hook script: `<script> hook` reads stdin and answers; anything else prints the usage."""

    def main(argv: list[str]) -> int:
        if argv[1:] == ["hook"]:
            return run(stdin_text(), answer)
        print(doc, file=sys.stderr)
        return 2

    return main


def bash_command(event: dict[str, Json]) -> str | None:
    """The command line of a Bash call, or None for any other call."""
    tool_input = event.get("tool_input")
    command = tool_input.get("command") if isinstance(tool_input, dict) else None
    return command if event.get("tool_name") == "Bash" and isinstance(command, str) else None
