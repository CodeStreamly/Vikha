"""The item in progress says what the agent does now, and an ask of several parts gets an item per part.

Used by `task_gate.py` (PreToolUse, every tool) once an item is in progress; `session_facts.py prompt` notes each of
the owner's own messages (`note`). The gate then refuses a call when:

- no item of the list changed after the owner's last message, or none in the last 15 minutes: the item in progress
  says what the agent did before, not what it does now;
- the message asks for several things and fewer items changed after it: lines of his own words (outside
  `<pasted_content>`) that start like `1)`, `2.` or `- ` are its parts, two or more need that many items; a message
  of 600 characters or more of his own words needs two. One item changed after it whose metadata carries
  `single_step` (the reason it is one step) passes.

An item changed is its file under the session's task folder (`keep_going.session_folder`), by its time on disk.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from docs_read import state
from parsing import Json, parse_json
from read_whole import PASTED

FRESH = 15 * 60  # seconds an item in progress stays the answer to "what is the agent on"
LONG = 600  # characters of the owner's own words that make an ask of several parts
PART = re.compile(r"^\s*(?:\d+[.)]|[-*])\s+\S", re.MULTILINE)
STALE = (
    "the item in progress was set before the owner's last message: TaskUpdate or TaskCreate the item for what you "
    "do now, then go on"
)
QUIET = "no item of the list changed in the last 15 minutes: TaskUpdate or TaskCreate the item for what you do now"
SPLIT = (
    "the owner's last message asks for {need} things and {have} item(s) changed after it: split it into numbered "
    "items, one per part, in the order you will do them (or give the one item metadata single_step with the reason)"
)


def asked_file(session: str) -> Path:
    """Where the owner's last message is noted: its time on disk, its length and its parts inside."""
    return state(session, "asked")


def parts_of(text: str) -> int:
    """How many listed parts the owner's own words hold (`1)`, `2.`, `- ` lines outside a paste)."""
    return sum(1 for _ in PART.finditer(PASTED.sub("", text)))


def note(session: str, text: str) -> None:
    """UserPromptSubmit of the owner's own message: keep its time, length and parts."""
    noted: Json = {"length": len(PASTED.sub("", text).strip()), "parts": parts_of(text)}
    asked_file(session).write_text(json.dumps(noted))


def needed(session: str) -> tuple[float, int] | None:
    """The time of the owner's last message and how many items it needs, or None when none was noted."""
    path = asked_file(session)
    noted = parse_json(path.read_text(encoding="utf-8")) if path.is_file() else None
    if not isinstance(noted, dict):
        return None
    length, listed = noted.get("length"), noted.get("parts")
    many = listed if isinstance(listed, int) and listed > 1 else 0
    return path.stat().st_mtime, many or (2 if isinstance(length, int) and length >= LONG else 0)


def single(path: Path) -> bool:
    """Does the item say it is one step on purpose (`single_step` in its metadata)?"""
    item = parse_json(path.read_text(encoding="utf-8", errors="replace"))
    meta = item.get("metadata") if isinstance(item, dict) else None
    return isinstance(meta, dict) and bool(meta.get("single_step"))


def refusal(session: str, folder: Path, now: float) -> str | None:
    """Why the item in progress does not tell what the agent does now, or None."""
    asked = needed(session)
    if asked is None:
        return None
    since, need = asked
    times = {path: path.stat().st_mtime for path in folder.glob("*.json")}
    changed = [path for path, at in times.items() if at >= since]
    if not changed:
        return STALE
    if now - max(times.values()) > FRESH:
        return QUIET
    if need > len(changed) and not any(single(path) for path in changed):
        return SPLIT.format(need=need, have=len(changed))
    return None
