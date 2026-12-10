"""The tool calls of the answer now ending, read from the session's transcript (`transcript_path`, JSON lines).

The answer starts after the last prompt of any kind: a `user` row outside a side chain, not a meta row, that carries
no `tool_result` (the owner's prompt, a peer message, a task notification). An answer to a peer message starts there
too, so writes of an earlier answer in the same turn are not counted again. After it, each `assistant` row's
`tool_use` blocks are the calls (`id`, `name`, `input`) and each `user` row's `tool_result` blocks their results
(`tool_use_id`, `content`). A line that does not parse (the last one may be half
written) is skipped. Results are text written by tools and so, sometimes, by others: a check counts in them, it
never quotes them back to the model.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from parsing import Json, parse_json

REFUSED = re.compile(r"\b40[134]\b|Not Found|Forbidden", re.IGNORECASE)
NOT_A_TURN = ("<cross-session-message", "<task-notification>", "[Subagent hand-back]")


@dataclass(frozen=True)
class Call:
    """One tool call of the answer and the text of its result ("" before it came)."""

    name: str
    tool_input: dict[str, Json]
    result: str
    failed: bool = False


def rows(transcript: Path) -> list[dict[str, Json]]:
    """Every row of the transcript that parses as a JSON object; none when the file is missing."""
    text = transcript.read_text(encoding="utf-8", errors="replace") if transcript.is_file() else ""
    parsed = [parse_json(line) for line in text.splitlines() if line.strip()]
    return [row for row in parsed if isinstance(row, dict)]


def blocks(row: dict[str, Json]) -> list[dict[str, Json]]:
    """The content blocks of a row's message."""
    message = row.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    return [block for block in content if isinstance(block, dict)] if isinstance(content, list) else []


def text_of(content: Json) -> str:
    """A prompt's or a result's text: the string, or its text blocks joined."""
    if isinstance(content, str):
        return content
    parts = [block.get("text") for block in content if isinstance(block, dict)] if isinstance(content, list) else []
    return "\n".join(part for part in parts if isinstance(part, str))


def prompts(row: dict[str, Json]) -> bool:
    """Does the row start an answer: a prompt, not a tool's result?"""
    aside = row.get("isSidechain") is True or row.get("isMeta") is True
    results = any(block.get("type") == "tool_result" for block in blocks(row))
    return row.get("type") == "user" and not aside and not results


def calls(transcript: Path) -> list[Call]:
    """The tool calls of the answer now ending, each with its result."""
    found = rows(transcript)
    start = max((index for index, row in enumerate(found) if prompts(row)), default=-1)
    tail = found[start + 1 :]
    answered = [block for row in tail for block in blocks(row) if block.get("type") == "tool_result"]
    results = {str(block.get("tool_use_id")): text_of(block.get("content")) for block in answered}
    failed = {
        str(block.get("tool_use_id"))
        for block in answered
        if block.get("is_error") is True or REFUSED.search(text_of(block.get("content")))
    }
    return [
        Call(
            str(block.get("name")),
            tool_input,
            results.get(str(block.get("id")), ""),
            str(block.get("id")) in failed,
        )
        for row in tail
        if row.get("type") == "assistant"
        for block in blocks(row)
        if block.get("type") == "tool_use" and isinstance(tool_input := block.get("input"), dict)
    ]
