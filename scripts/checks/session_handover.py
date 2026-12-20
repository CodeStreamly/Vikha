# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Hands a new session what the last one left: the owner's last words and the open items of the task list.

A session started fresh or by `/clear` begins with an empty context, and the owner clears the chat often. This
SessionStart hook (`.claude/settings.json`, matcher `startup|clear|compact`) reads the newest other transcript in the
project's transcript folder and the task list (the shared one `CLAUDE_CODE_TASK_LIST_ID` names, else that session's
own), and adds both to what the agent reads first. After a compaction it hands back instead the owner's words that
`compact_keep.py` kept before it, newest first, with that file's path: the summary retells his decisions, his words
are them. It only reads; a missing folder, file or a broken line is skipped.

    python scripts/checks/session_handover.py      the SessionStart event on stdin
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from compact_keep import kept_words, latest_kept
from owner_words import owner_said, text_of
from parsing import Unparsed, context, parse_json, stdin_text

SOURCES = ("startup", "clear")
WORDS = 8
LONGEST = 500
KEPT_LONGEST = 1500
KEPT_BUDGET = 8000


def owner_words(transcript: Path, last: int = WORDS) -> list[str]:
    """The last messages the person typed in a transcript, each cut to its first characters."""
    return [said[:LONGEST] for said in owner_said(transcript)[-last:]]


def last_session(current: Path) -> Path | None:
    """The newest transcript in the current one's folder, other than the current one."""
    others = [path for path in current.parent.glob("*.jsonl") if path != current]
    return max(others, key=modified, default=None)


def modified(path: Path) -> float:
    """When a file was last written, in seconds."""
    return path.stat().st_mtime


def by_number(path: Path) -> tuple[int, str]:
    """A task file's sort key: 9.json before 10.json."""
    return len(path.stem), path.stem


def open_items(folder: Path) -> list[str]:
    """`#id [status] subject` for every item of a task list that is not completed, by its number."""
    items = []
    for path in sorted(folder.glob("*.json"), key=by_number):
        task = parse_json(path.read_text(encoding="utf-8", errors="replace"))
        status = text_of(task, "status")
        if status and status != "completed":
            items.append(f"#{text_of(task, 'id')} [{status}] {text_of(task, 'subject')}")
    return items


def handover(current: Path, list_id: str) -> str:
    """The text a new session reads first, "" when the last session left nothing."""
    previous = last_session(current)
    words = owner_words(previous) if previous is not None else []
    tasks = current.parents[2] / "tasks"
    shared = list_id or (f"session-{previous.stem[:8]}" if previous is not None else "")
    items = open_items(tasks / shared) if shared else []
    parts = []
    if words:
        parts.append("The owner's last words in the last session, oldest first:\n" + "\n".join(f"- {w}" for w in words))
    if items:
        parts.append("Open items of the task list (TaskList shows them):\n" + "\n".join(items))
    return "\n\n".join(parts)


def after_compaction(root: Path, session_id: str) -> str:
    """The owner's words kept before this session's compaction, newest first within the budget; "" when none."""
    path = latest_kept(root, session_id)
    lines: list[str] = []
    for said in reversed(kept_words(path) if path is not None else []):
        line = f"- {said[:KEPT_LONGEST]}"
        if sum(len(kept) + 1 for kept in lines) + len(line) + 1 > KEPT_BUDGET:
            break
        lines.append(line)
    if not lines:
        return ""
    lead = (
        f"This session was compacted. Before it, the owner's messages were saved word for word in {path}, "
        "with git's HEAD and status of that moment. The summary is not a source of the owner's decisions: "
        "his own words are."
    )
    return "\n".join([lead, "The owner's last words, newest first:", *lines])


def main(event_text: str, list_id: str, project: str = "") -> str:
    """The hook's answer to a SessionStart event, "" when there is nothing to hand over."""
    event = parse_json(event_text)
    folder = project or text_of(event, "cwd")
    if text_of(event, "source") == "compact" and folder:
        text = after_compaction(Path(folder), text_of(event, "session_id"))
        return context("SessionStart", text) if text else ""
    if isinstance(event, Unparsed) or text_of(event, "source") not in SOURCES:
        return ""
    transcript = Path(text_of(event, "transcript_path"))
    if not transcript.name or len(transcript.parents) < 3:
        return ""
    text = handover(transcript, list_id)
    return context("SessionStart", text) if text else ""


if __name__ == "__main__":
    environ = os.environ
    sys.stdout.write(
        main(stdin_text(), environ.get("CLAUDE_CODE_TASK_LIST_ID", ""), environ.get("CLAUDE_PROJECT_DIR", ""))
    )
