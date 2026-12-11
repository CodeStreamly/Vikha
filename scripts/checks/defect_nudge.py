"""A tool call that failed becomes an item of the session task list at once, never a note at the end of the answer.

A Claude Code PostToolUseFailure hook (`.claude/settings.json`, every tool). No hook can add a task itself (the
`TaskCreated` event only checks one, Claude Code's hooks reference), so at the moment a call fails this one tells the
agent to TaskCreate an item for the failure, unless the item in progress is that very work, and to fix it or record
it (`AGENTS.md`: a defect found is handled in the same answer). `task_gate.py` keeps the agent from working without
items. The owner asked for it on 11 Dec 2026.

    python scripts/checks/defect_nudge.py hook       the failure on stdin, the note on stdout
"""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

from calls import main_of
from parsing import Json, context

LEVEL = "nudge"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
CACHE = Path.home() / ".cache" / "vikha"  # the errors already named, per session
NOTE = (
    "This {tool} call failed. If the failure is not the very thing the item in progress is fixing, TaskCreate an item "
    "for it now (what failed and why, in plain words) and handle it in this answer: fixed with the proof, or recorded "
    "at file:line or in a task file. A false refusal or a wrong result is a defect, never acceptable."
)


def decide(event: dict[str, Json], cache: Path = CACHE) -> str | None:
    """The note for a failed call; None for an interrupt, a bare `Exit code 1` (a search that found nothing) or the
    same error said before in this session."""
    error, tool, session = event.get("error"), event.get("tool_name"), event.get("session_id")
    text = error.strip() if isinstance(error, str) else ""
    if event.get("is_interrupt") is True or text == "Exit code 1":
        return None
    name = tool if isinstance(tool, str) else "tool"
    said = cache / f"defects-{''.join(c for c in str(session) if c.isalnum() or c in '-_')}"
    key = hashlib.sha256(f"{name}\n{text[:400]}".encode()).hexdigest()
    seen = said.read_text(encoding="utf-8").split() if said.is_file() else []
    if key in seen:
        return None
    cache.mkdir(parents=True, exist_ok=True)
    said.write_text("\n".join([*seen, key]), encoding="utf-8")
    return context("PostToolUseFailure", NOTE.format(tool=name))


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
