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
from dataclasses import dataclass
from pathlib import Path

from english import target, written_text
from guarded import APPROVALS, resolved
from parsing import Json, deny, parse_json, stdin_text
from repo import ROOT

__all__ = ["APPROVALS", "WRITES", "FileCall", "denying", "file_call", "main_of", "run"]

WRITES = frozenset({"Write", "Edit", "MultiEdit"})
UNREADABLE = "the hook could not read this call as a JSON object, so it does not let it through: run it again"


@dataclass(frozen=True)
class FileCall:
    """A Write, Edit or MultiEdit on a file of the repository: the whole file before and after, and the parts."""

    tool: str
    relative: str
    before: str
    after: str
    removed: str
    added: str


def edits_of(tool: str, tool_input: dict[str, Json]) -> list[dict[str, Json]]:
    """The edits a call makes: a MultiEdit's list, or an Edit as one; a Write has none."""
    edits = tool_input.get("edits") if tool == "MultiEdit" else [tool_input] if tool == "Edit" else []
    return [e for e in edits if isinstance(e, dict)] if isinstance(edits, list) else []


def after(tool: str, tool_input: dict[str, Json], before: str) -> str:
    """The file's text once the call has run: Write's content, or the edits applied to `before`."""
    if tool == "Write":
        content = tool_input.get("content")
        return content if isinstance(content, str) else before
    text = before
    for edit in edits_of(tool, tool_input):
        old, new = edit.get("old_string"), edit.get("new_string")
        if isinstance(old, str) and isinstance(new, str) and old:
            text = text.replace(old, new) if edit.get("replace_all") else text.replace(old, new, 1)
    return text


def replaced_text(tool: str, tool_input: dict[str, Json], before: str) -> str:
    """What the call takes out: an Edit's old strings, or the whole file a Write replaces."""
    if tool == "Write":
        return before
    parts = [edit.get("old_string") for edit in edits_of(tool, tool_input)]
    return "\n".join(p for p in parts if isinstance(p, str))


def file_call(event: dict[str, Json], root: Path = ROOT) -> FileCall | None:
    """The call as a FileCall, or None when it is no write to a file of this repository."""
    tool, tool_input = event.get("tool_name"), event.get("tool_input")
    if tool not in WRITES or not isinstance(tool_input, dict):
        return None
    relative, raw = target(tool_input, root), tool_input.get("file_path")
    if relative is None or not isinstance(raw, str):
        return None
    path = resolved(raw, root)
    before = path.read_text(encoding="utf-8") if path.is_file() else ""
    name = str(tool)
    return FileCall(
        tool=name,
        relative=relative,
        before=before,
        after=after(name, tool_input, before),
        removed=replaced_text(name, tool_input, before),
        added=written_text(tool_input),
    )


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
