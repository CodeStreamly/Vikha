# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Keeps the owner's last words and the repository's state word for word before a compaction summarises them.

A compaction replaces the conversation with a summary, and a summary retells the owner's decisions in other words.
This PreCompact hook (`.claude/settings.json`, manual and auto) writes his last messages from the whole transcript,
git's HEAD and status, the event's trigger and its instructions to `.claude/state/compact/<session>/<time>.json`
(git ignores it), points `latest` there, and prints one line naming that file, which Claude Code adds to the
summary's instructions. `session_handover.py` hands the words back when the session goes on (source `compact`).
A missing transcript, a session without words or a broken event keeps nothing and prints nothing.

    python scripts/checks/compact_keep.py      the PreCompact event on stdin
"""

from __future__ import annotations

import json
import os
import re
import sys
from datetime import UTC, datetime
from pathlib import Path

from owner_words import owner_said, text_of
from parsing import Json, parse_json, stdin_text
from session_facts import changes, head

KEPT = Path(".claude/state/compact")
WORDS = 30
SESSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]*")
POINTER = "latest"


def session_folder(root: Path, session_id: str) -> Path | None:
    """Where a session's kept files live, None for an id that could leave that folder."""
    return root / KEPT / session_id if SESSION.fullmatch(session_id) else None


def keep(root: Path, event: dict[str, Json], now: datetime) -> Path | None:
    """Write the kept file of this compaction and point `latest` at it; None when there is nothing to keep."""
    folder = session_folder(root, text_of(event, "session_id"))
    words = owner_said(Path(text_of(event, "transcript_path") or "."))[-WORDS:]
    if folder is None or not words:
        return None
    owner: list[Json] = [*words]
    kept: Json = {
        "saved_at": now.isoformat(),
        "session_id": folder.name,
        "trigger": text_of(event, "trigger"),
        "custom_instructions": text_of(event, "custom_instructions"),
        "head": head(root),
        "status": changes(root),
        "owner_words": owner,
    }
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{now.astimezone(UTC):%Y%m%dT%H%M%SZ}.json"
    path.write_text(json.dumps(kept, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (folder / POINTER).write_text(path.name, encoding="utf-8")
    return path


def latest_kept(root: Path, session_id: str) -> Path | None:
    """The newest kept file of a session, None when it has none (or the pointer leads out of its folder)."""
    folder = session_folder(root, session_id)
    pointer = folder / POINTER if folder is not None else None
    name = pointer.read_text(encoding="utf-8").strip() if pointer is not None and pointer.is_file() else ""
    path = folder / name if folder is not None and SESSION.fullmatch(name.removesuffix(".json")) else None
    return path if path is not None and path.is_file() else None


def kept_words(path: Path) -> list[str]:
    """The owner's words in a kept file, oldest first; none when it does not parse."""
    kept = parse_json(path.read_text(encoding="utf-8", errors="replace")) if path.is_file() else None
    words = kept.get("owner_words") if isinstance(kept, dict) else None
    return [word for word in words if isinstance(word, str)] if isinstance(words, list) else []


def main(event_text: str, project: str, now: datetime) -> str:
    """The hook's line for the summary's instructions, "" when nothing was kept."""
    event = parse_json(event_text)
    folder = project or text_of(event, "cwd")
    if not isinstance(event, dict) or not folder:
        return ""
    path = keep(Path(folder), event, now)
    return f"The owner's decisions are kept in his own words in {path}.\n" if path is not None else ""


if __name__ == "__main__":
    sys.stdout.write(main(stdin_text(), os.environ.get("CLAUDE_PROJECT_DIR", ""), datetime.now().astimezone()))
