# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The owner's own messages in a Claude Code transcript, read for the session hooks.

A transcript is JSONL in a shape Claude Code does not document, so it is read tolerantly: a message the person typed
is a `user` entry whose `origin.kind` is `human` (its content a string or a list of text parts), and one he sent
while a turn ran is an `attachment` of type `queued_command` with the same origin. A transcript can be hundreds of
megabytes, so only lines that name `"human"` or hold an answered question window are parsed. An answer he chose in
a question window is a `user` entry with no origin whose `toolUseResult` holds the `questions` and his `answers`
(and his notes under `annotations`): it is read as his word too, each question with its answer. Used by
`session_handover.py` and `compact_keep.py`.
"""

from __future__ import annotations

from pathlib import Path

from parsing import Json, Unparsed, parse_json

HUMAN = '"human"'
WINDOW = ('"toolUseResult"', '"questions"', '"answers"')


def text_of(value: Json | Unparsed, key: str) -> str:
    """The string under `key` of a JSON object, "" when it is not one (or did not parse)."""
    item = value.get(key) if isinstance(value, dict) else None
    return item if isinstance(item, str) else ""


def content_text(content: Json) -> str:
    """A message's text: the string itself, or its text parts joined by line breaks."""
    if isinstance(content, str):
        return content
    parts = content if isinstance(content, list) else []
    return "\n".join(text for part in parts if (text := text_of(part, "text")))


def said_by_owner(entry: Json | Unparsed) -> str:
    """What the person typed or queued in one transcript entry, "" for any other entry."""
    if not isinstance(entry, dict):
        return ""
    kind = text_of(entry, "type")
    holder = entry.get("attachment" if kind == "attachment" else "message")
    origin = holder.get("origin") if kind == "attachment" and isinstance(holder, dict) else entry.get("origin")
    if kind not in {"user", "attachment"} or text_of(origin, "kind") != "human" or not isinstance(holder, dict):
        return ""
    queued = kind == "attachment" and text_of(holder, "type") == "queued_command"
    content = holder.get("prompt") if queued else holder.get("content") if kind == "user" else None
    return content_text(content).strip()


def chosen(question: Json, window: dict[str, Json]) -> str:
    """One question of a window with the answer the person chose and his note, "" when he chose none."""
    asked = text_of(question, "question")
    answer = text_of(window.get("answers"), asked)
    notes = window.get("annotations")
    note = text_of(notes.get(asked) if isinstance(notes, dict) else None, "notes")
    if not asked or not answer:
        return ""
    said = f"Asked ({text_of(question, 'header')}): {asked}\nChosen: {answer}"
    return f"{said}\nHis note: {note}" if note else said


def chosen_in_window(entry: Json | Unparsed) -> str:
    """What the person chose in a question window, each question with its answer; "" for any other entry."""
    window = entry.get("toolUseResult") if isinstance(entry, dict) else None
    questions = window.get("questions") if isinstance(window, dict) else None
    if text_of(entry, "type") != "user" or not isinstance(window, dict) or not isinstance(questions, list):
        return ""
    return "\n".join(said for question in questions if (said := chosen(question, window)))


def owner_said(transcript: Path) -> list[str]:
    """Every message the person typed, queued or chose in a question window, oldest first; none when it is missing."""
    if not transcript.is_file():
        return []
    words = []
    with transcript.open(encoding="utf-8", errors="replace") as lines:
        for line in lines:
            entry = parse_json(line) if HUMAN in line or all(mark in line for mark in WINDOW) else None
            said = said_by_owner(entry) or chosen_in_window(entry)
            if said:
                words.append(said)
    return words
