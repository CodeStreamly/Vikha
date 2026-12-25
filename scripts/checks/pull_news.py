# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a pull of the board names as new since the last one: the cards the design made ready and the issues that got
a comment, so a session that starts sees what the design session left while it was closed.

A pull keeps, beside the task copy (`SEEN`, not in git), each issue's folder, how many comments of the team it has
and a mark of the last one; the next pull compares the board with that. The same record carries, under `NAMED`, the
tasks the pull named (`named_tasks.py`), which nothing here reads. Nothing here reaches GitHub or a file: the pull
(`tasks_pull.py`) reads and writes the record.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

from design_release import TAG
from parsing import Json, Unparsed, decode, firsts, parse_json

if TYPE_CHECKING:
    from tasks_board import Task

SEEN = Path("Docs/Tasks/last-pull.json")
NAMED = "named"  # the record's one key that is no issue's number
DESIGN = "Design"
# where a card the design made ready lands: Todo, or Blocked while one of its blockers is open (`board_blocked.py`)
READY = ("Backlog", "Blocked")
FIRST = "no earlier pull to compare with"
UNREADABLE = "what the last pull kept is not a record of the board"


@dataclass(frozen=True)
class Mark:
    """What a pull keeps of one issue: its folder, its comments' count, and a mark of the last comment (the count
    alone stops growing at the hundred comments a pull reads)."""

    folder: str
    comments: int
    last: str


def mark(task: Task) -> Mark:
    """What a pull keeps of `task`."""
    stamp = ""
    if task.said:
        last = task.said[-1]
        stamp = hashlib.sha256(f"{last.day}\n{last.body}".encode()).hexdigest()[:16]
    return Mark(task.folder, len(task.said), stamp)


def kept(tasks: list[Task], named: Json = None) -> str:
    """The board as a pull keeps it for the next one to compare with, and the tasks it `named`, when given."""
    marks: dict[str, Json] = {
        str(task.number): [found.folder, found.comments, found.last] for task in tasks for found in [mark(task)]
    }
    record = marks if named is None else {**marks, NAMED: named}
    return json.dumps(record, sort_keys=True) + "\n"


def entry(value: Json) -> Mark | None:
    """One kept entry read back, when it is `[folder, comments, last comment]`."""
    match value:
        case [str(folder), int(comments), str(last)]:
            return Mark(folder, comments, last)
        case _:
            return None


def recorded(data: bytes) -> dict[str, Json] | Unparsed:
    """The record an earlier pull left, its entries not yet read, or why `data` is not one."""
    text = decode(data)
    document = text if isinstance(text, Unparsed) else parse_json(text)
    if isinstance(document, Unparsed):
        return Unparsed(f"{UNREADABLE}: {document.reason}")
    return document if isinstance(document, dict) else Unparsed(f"{UNREADABLE}: not a map of issues")


def seen(data: bytes) -> dict[int, Mark] | Unparsed:
    """What an earlier pull kept, read back by issue number, or why `data` is not that."""
    document = recorded(data)
    if isinstance(document, Unparsed):
        return document
    found = {number: entry(value) for number, value in document.items() if number != NAMED}
    marks = {int(number): one for number, one in found.items() if number.isdecimal() and one is not None}
    if len(marks) != len(found):
        return Unparsed(f"{UNREADABLE}: an entry is not an issue's number with its folder, comments and last comment")
    return marks


def version(task: Task) -> str:
    """The design version the task's comments name last, or that none does."""
    tags = [tag for comment in task.said for tag in firsts(TAG, comment.body)]
    return tags[-1] if tags else "no version tag in its comments"


def ready(task: Task, before: dict[int, Mark]) -> bool:
    """Did the card come to Todo from the Design view since `before`?"""
    was = before.get(task.number)
    return was is not None and was.folder == DESIGN and task.folder in READY


def commented(task: Task, before: dict[int, Mark]) -> bool:
    """Did the issue get a comment of the team since `before`? An issue `before` lacks counts with any comment."""
    was, now = before.get(task.number, Mark("", 0, "")), mark(task)
    return now.comments > was.comments or (now.comments == was.comments and now.last != was.last)


def by_number(task: Task) -> int:
    """The issue's number: the order a pull names issues in."""
    return task.number


def news(tasks: list[Task], before: dict[int, Mark] | Unparsed) -> list[str]:
    """The lines a pull says about what came since `before`: the cards the design made ready, each with its design
    version, then the issues with a new comment; one line when nothing came, and why when there is no `before`."""
    if isinstance(before, Unparsed):
        return [before.reason]
    board = sorted(tasks, key=by_number)
    drawn = ", ".join(f"#{task.number} ({version(task)})" for task in board if ready(task, before))
    said = ", ".join(f"#{task.number}" for task in board if commented(task, before))
    lines = [f"{what}: {found}" for what, found in (("ready from the design", drawn), ("a new comment", said)) if found]
    return lines or ["nothing new since the last pull"]
