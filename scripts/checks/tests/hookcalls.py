"""What the hook tests share: tool calls as Claude Code sends them, and reading a hook's answer."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from parsing import parse_json
from repo import ROOT

SESSION = "session-1"
PAGE = ROOT / "apps/gantt/web"


def call(tool: str, **tool_input: object) -> dict[str, object]:
    return {"session_id": SESSION, "tool_name": tool, "tool_input": tool_input}


def edit(path: str, old: str, new: str) -> dict[str, object]:
    return call("Edit", file_path=path, old_string=old, new_string=new)


def write(path: str, content: str) -> dict[str, object]:
    return call("Write", file_path=path, content=content)


def output_of(answer: str | None) -> dict[str, object]:
    """The `hookSpecificOutput` of a hook's answer; fails the test when there is none."""
    assert answer is not None
    document = parse_json(answer)
    output = document.get("hookSpecificOutput") if isinstance(document, dict) else None
    assert isinstance(output, dict)
    return output


def reason_of(answer: str | None) -> str:
    """The reason of a deny answer; fails the test when the answer is no deny."""
    output = output_of(answer)
    assert output["permissionDecision"] == "deny"
    return str(output["permissionDecisionReason"])


def context_of(answer: str | None) -> str:
    """The additional context of a hook's answer; fails the test when there is none."""
    return str(output_of(answer)["additionalContext"])


@contextmanager
def page_file(code: str, folder: str = "test") -> Iterator[Path]:
    """A TypeScript file in a folder of the page for the length of the block (ESLint's type-aware rules need a
    file its tsconfig includes); the block's end takes it away again."""
    path = PAGE / folder / "trapProbe.ts"
    path.write_text(code, encoding="utf-8")
    try:
        yield path
    finally:
        path.unlink()
