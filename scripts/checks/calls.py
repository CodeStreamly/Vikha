"""What the Claude Code hooks of this repository share: the call they judge, and how they answer it.

A hook reads one tool call as JSON on stdin (`session_id`, `tool_name`, `tool_input`, for PostToolUse also
`tool_response`) and answers on stdout: a PreToolUse deny with its reason, or context the agent reads at once. A call
that is not JSON, or not one the hook judges, passes without a word.
"""

from __future__ import annotations

import hashlib
import json
import sys
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from english import target, written_text
from parsing import parse_json
from repo import ROOT

WRITES = frozenset({"Write", "Edit", "MultiEdit"})
ONCE = Path(tempfile.gettempdir()) / "vikha-hooks"


@dataclass(frozen=True)
class FileCall:
    """A Write, Edit or MultiEdit on a file of the repository: the whole file before and after, and the parts."""

    tool: str
    relative: str
    before: str
    after: str
    removed: str
    added: str


def edits_of(tool: str, tool_input: dict[str, object]) -> list[dict[str, object]]:
    """The edits a call makes: a MultiEdit's list, or an Edit as one; a Write has none."""
    edits = tool_input.get("edits") if tool == "MultiEdit" else [tool_input] if tool == "Edit" else []
    return [e for e in edits if isinstance(e, dict)] if isinstance(edits, list) else []


def after(tool: str, tool_input: dict[str, object], before: str) -> str:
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


def replaced_text(tool: str, tool_input: dict[str, object], before: str) -> str:
    """What the call takes out: an Edit's old strings, or the whole file a Write replaces."""
    if tool == "Write":
        return before
    parts = [edit.get("old_string") for edit in edits_of(tool, tool_input)]
    return "\n".join(p for p in parts if isinstance(p, str))


def file_call(event: dict[str, object], root: Path = ROOT) -> FileCall | None:
    """The call as a FileCall, or None when it is no write to a file of this repository."""
    tool, tool_input = event.get("tool_name"), event.get("tool_input")
    if tool not in WRITES or not isinstance(tool_input, dict):
        return None
    relative = target(tool_input, root)
    if relative is None:
        return None
    path = root / relative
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


def first_time(event: dict[str, object], key: str) -> bool:
    """True the first time this session meets `key`, and remembers it (in `ONCE`); False on every later call."""
    folder = ONCE
    session = str(event.get("session_id") or "no-session")
    digest = hashlib.sha256(f"{session}\0{key}".encode()).hexdigest()[:24]
    marker = folder / digest
    if marker.exists():
        return False
    folder.mkdir(parents=True, exist_ok=True)
    marker.write_text(key, encoding="utf-8")
    return True


def deny(reason: str) -> str:
    """A PreToolUse answer that refuses the call, with the reason the agent reads."""
    output = {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason}
    return json.dumps({"hookSpecificOutput": output})


def context(event_name: str, text: str) -> str:
    """An answer that adds `text` to what the agent reads right after the call."""
    return json.dumps({"hookSpecificOutput": {"hookEventName": event_name, "additionalContext": text}})


def run(stdin: str, answer: Callable[[dict[str, object]], str | None]) -> int:
    """Read the call, print the hook's answer when it has one; always exit 0 (the answer carries the decision)."""
    event = parse_json(stdin)
    reply = answer(event) if isinstance(event, dict) else None
    if reply is not None:
        print(reply)
    return 0


def denying(decide: Callable[[dict[str, object]], str | None]) -> Callable[[dict[str, object]], str | None]:
    """A hook's answer from a decider that gives only the reason to refuse."""

    def answer(event: dict[str, object]) -> str | None:
        reason = decide(event)
        return deny(reason) if reason is not None else None

    return answer


def main_of(answer: Callable[[dict[str, object]], str | None], doc: str | None) -> Callable[[list[str]], int]:
    """The `main` of a hook script: `<script> hook` reads stdin and answers; anything else prints the usage."""

    def main(argv: list[str]) -> int:
        if argv[1:] == ["hook"]:
            return run(sys.stdin.read(), answer)
        print(doc, file=sys.stderr)
        return 2

    return main
