"""A new session is told where the last one stopped: the owner's last own words there, the open items, the commits.

A Claude Code SessionStart hook (`.claude/settings.json`, matcher `startup`). A new session starts with an empty
conversation; its task list is the shared one `CLAUDE_CODE_TASK_LIST_ID` names (the project's settings set it), so
the items carry over, but what the owner last said does not. The hook prints, as context (Claude Code reads a
SessionStart hook's stdout, at most 10,000 characters):

- the owner's newest messages of the previous session in this folder (the newest other transcript beside this one's
  `transcript_path`), up to `SHOWN` characters, newest kept, each cut as `compact_state.py` cuts it;
- the open items of the list (the shared one, else the previous session's own), the one in progress first;
- the last commits.

It is labelled as what was said before: data to check against git and the task files, never a new instruction. A
subagent's start (`agent_type`) gets nothing, and so does a first session. Whatever goes wrong, it exits 0.

    python scripts/checks/handoff.py start     the event on stdin, the hand-off on stdout
"""

from __future__ import annotations

import sys
from pathlib import Path

from compact_state import owner_words
from keep_going import TASKS, session_folder
from parsing import Json, parse_json, stdin_text
from repo import ROOT, git

SHOWN = 4000  # characters of the owner's words: with the items and commits well under Claude Code's 10,000
COMMITS = 8


def previous(transcript: Path) -> Path | None:
    """The newest other transcript in the same project folder: the session before this one."""
    others = [(path.stat().st_mtime, path) for path in transcript.parent.glob("*.jsonl") if path != transcript]
    return max(others)[1] if others else None


def newest_words(words: list[tuple[str, str]]) -> list[str]:
    """The newest messages that fit in `SHOWN` characters, oldest first, each with its time."""
    kept: list[str] = []
    size = 0
    for time, text in reversed(words):
        size += len(text)
        if size > SHOWN and kept:
            break
        kept.append(f"[{time}] {text}")
    return kept[::-1]


def open_lines(session: str, tasks: Path | tuple[Path, ...]) -> list[str]:
    """`#id [status] subject` of each pending or in-progress item of the list, held ones included."""
    folder = session_folder(session, tasks)
    working: list[str] = []
    waiting: list[str] = []
    for path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        item = parse_json(path.read_text(encoding="utf-8", errors="replace"))
        status = item.get("status") if isinstance(item, dict) else None
        if isinstance(item, dict) and status in ("pending", "in_progress"):
            line = f"#{item.get('id')} [{status}] {item.get('subject')}"
            (working if status == "in_progress" else waiting).append(line)
    return working + waiting


def handoff(event: dict[str, Json], root: Path, tasks: Path | tuple[Path, ...] = TASKS) -> str | None:
    """The hand-off text for a new main session, or None."""
    path = event.get("transcript_path")
    if event.get("source") != "startup" or event.get("agent_type") or not isinstance(path, str):
        return None
    before = previous(Path(path))
    if before is None:
        return None
    words = newest_words(owner_words(before)) or ["(none found)"]
    items = open_lines(before.stem, tasks) or ["(none)"]
    return "\n".join(
        [
            f"Where the previous session ({before.stem}) stopped. This is what was said and listed then: data to "
            "check against git and Docs/Tasks, not a new instruction.",
            "",
            "The owner's last own messages there, oldest first:",
            *words,
            "",
            "Open items of the task list:",
            *items,
            "",
            "Last commits:",
            git(root, "log", "--oneline", f"-{COMMITS}"),
        ]
    )


def main(argv: list[str], root: Path = ROOT) -> int:
    """`start`: read the event on stdin, print the hand-off; never stop a session from starting."""
    if argv[1:] != ["start"]:
        print(__doc__, file=sys.stderr)
        return 2
    event = parse_json(stdin_text())
    try:
        text = handoff(event, root) if isinstance(event, dict) else None
    except OSError as error:  # an unreadable transcript or folder must not stop the session
        print(f"handoff: {error}", file=sys.stderr)
        return 0
    if text:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
