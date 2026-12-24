# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Lines of a Claude Code transcript (JSONL) as the harness writes them, and the context a hook's answer adds:
what the tests of the session hooks share."""

from __future__ import annotations

import json
from pathlib import Path

from parsing import Json, parse_json


def said(text: str, kind: str = "human") -> str:
    """A transcript line with a message the person (or the harness) wrote, its content one string."""
    line: Json = {"type": "user", "origin": {"kind": kind}, "message": {"role": "user", "content": text}}
    return json.dumps(line)


def said_in_parts(*texts: str) -> str:
    """A transcript line with a message the person wrote, its content a list of text parts (compact JSON)."""
    parts: list[Json] = [{"type": "text", "text": text} for text in texts]
    line: Json = {"type": "user", "origin": {"kind": "human"}, "message": {"role": "user", "content": parts}}
    return json.dumps(line, separators=(",", ":"))


def queued(text: str) -> str:
    """A transcript line with a message the person sent while a turn ran."""
    attachment: Json = {"type": "queued_command", "prompt": text, "origin": {"kind": "human"}}
    line: Json = {"type": "attachment", "attachment": attachment}
    return json.dumps(line)


def answered(window: Json) -> str:
    """A transcript line with the result of a question window the person answered (compact JSON, no origin)."""
    line: Json = {"type": "user", "message": {"role": "user", "content": []}, "toolUseResult": window}
    return json.dumps(line, separators=(",", ":"))


def write_transcript(path: Path, lines: list[str]) -> Path:
    """A transcript file with these lines, its folders made as needed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def added_context(answer_text: str) -> str:
    """The context a SessionStart answer adds, "" when it adds none."""
    answer = parse_json(answer_text or "null")
    output = answer.get("hookSpecificOutput") if isinstance(answer, dict) else None
    text = output.get("additionalContext") if isinstance(output, dict) else None
    return text if isinstance(text, str) else ""
