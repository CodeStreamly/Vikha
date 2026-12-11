"""No tool call while the session's task list has no item in progress: the owner always sees what the agent is on.

A Claude Code PreToolUse hook (`.claude/settings.json`, every tool). It reads the session's own list the way
`keep_going.py` does (`tasks/<session>/*.json` under `CLAUDE_CONFIG_DIR` or `~/.claude`, the folder changed last) and
refuses the call unless one item is `in_progress` and neither paused nor waiting. Claude Code empties the list when
every item is completed, so new work after the last item needs a new one first. Free are the calls that keep the
list itself (TaskCreate, TaskUpdate, TaskList, TaskGet, TodoWrite), ToolSearch (to load them) and AskUserQuestion;
a subagent's call (`agent_id` in the input) passes, as its work belongs to the item that started it. On models where
the task tools are off by default (Opus 5.5, Fable) `.claude/settings.json` turns them on
(`CLAUDE_CODE_ENABLE_TODO_TOOLS=1`, Claude Code's tools reference), so the gate never locks a session out. The
owner asked for it on 11 Dec 2026 («without tasks you do not work»).

    python scripts/checks/task_gate.py hook       the call on stdin, a refusal or nothing on stdout
"""

from __future__ import annotations

import sys
from pathlib import Path

from calls import denying, main_of
from keep_going import TASKS, open_items
from parsing import Json

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
FREE = frozenset({"TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "TodoWrite", "ToolSearch", "AskUserQuestion"})


def decide(event: dict[str, Json], tasks: Path | tuple[Path, ...] = TASKS) -> str | None:
    """Why the call is refused, or None when an item is in progress or the call is free."""
    session = event.get("session_id")
    if event.get("tool_name") in FREE or event.get("agent_id") or not isinstance(session, str):
        return None
    if any(item.get("status") == "in_progress" for item in open_items(session, tasks)):
        return None
    return (
        "no item of the session task list is in progress. First TaskCreate one concrete item for what the owner asked "
        "(what, not '1 of 4') and TaskUpdate it to in_progress, then do the work; keep it open until the answer is "
        "given. The owner reads the list to see what the agent is on"
    )


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
