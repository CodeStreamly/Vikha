"""A tool call that failed becomes an item of the session task list at once, never a note at the end of the answer.

A Claude Code PostToolUseFailure hook (`.claude/settings.json`, every tool). No hook can add a task itself (the
`TaskCreated` event only checks one, Claude Code's hooks reference), so at the moment a call fails this one tells the
agent to TaskCreate an item for the failure, unless the item in progress is that very work, and to fix it or record
it (`AGENTS.md`: a defect found is handled in the same answer). `task_gate.py` keeps the agent from working without
items. The owner asked for it on 11 Dec 2026.

    python scripts/checks/defect_nudge.py hook       the failure on stdin, the note on stdout
"""

from __future__ import annotations

import sys

from calls import main_of
from parsing import Json, context

LEVEL = "nudge"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
NOTE = (
    "This {tool} call failed. If the failure is not the very thing the item in progress is fixing, TaskCreate an item "
    "for it now (what failed and why, in plain words) and handle it in this answer: fixed with the proof, or recorded "
    "at file:line or in a task file. A false refusal or a wrong result is a defect, never acceptable."
)


def decide(event: dict[str, Json]) -> str | None:
    """The note for a failed call; None for an interrupt the person made."""
    if event.get("is_interrupt") is True:
        return None
    tool = event.get("tool_name")
    return context("PostToolUseFailure", NOTE.format(tool=tool if isinstance(tool, str) else "tool"))


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
