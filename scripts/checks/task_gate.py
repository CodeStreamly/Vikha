"""No tool call while the session's task list has no item in progress: the owner always sees what the agent is on.

A Claude Code PreToolUse hook (`.claude/settings.json`, every tool). It reads the session's own list the way
`keep_going.py` does (`tasks/<session>/*.json` under `CLAUDE_CONFIG_DIR` or `~/.claude`, the folder changed last) and
refuses the call unless one item is `in_progress` and neither paused nor waiting, and the list says what the agent
does now: changed after the owner's last message and in the last 15 minutes, with an item per part of an ask of
several parts (`ask_parts.py`). Claude Code empties the list when
every item is completed, so new work after the last item needs a new one first. Free are the calls that keep the
list itself (TaskCreate, TaskUpdate, TaskList, TaskGet, TodoWrite), ToolSearch (to load them) and AskUserQuestion;
a subagent's call (`agent_id` in the input) passes, as its work belongs to the item that started it. On models where
the task tools are off by default (Opus 5.5, Fable) `.claude/settings.json` turns them on
(`CLAUDE_CODE_ENABLE_TODO_TOOLS=1`, Claude Code's tools reference), so the gate never locks a session out. The list
reader is imported only when a call needs it, and a reader that fails (even on import, as a half-edited
`keep_going.py` does) leaves Read, Edit and Write open, so the agent can repair it: the hook runs with
`onFailure: block` on every tool, and a crash would otherwise lock the agent out of every tool. The owner asked for it
on 11 Dec 2026 («without tasks you do not work»).

    python scripts/checks/task_gate.py hook       the call on stdin, a refusal or nothing on stdout
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

from calls import denying, main_of
from parsing import Json

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
REPAIR = frozenset({"Read", "Edit", "Write", "MultiEdit"})  # still allowed when the list reader itself is broken
FREE = frozenset({"TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "TodoWrite", "ToolSearch", "AskUserQuestion"})
NONE = (
    "no item of the session task list is in progress. First TaskCreate one concrete item for what the owner asked "
    "(what, not '1 of 4') and TaskUpdate it to in_progress, then do the work; keep it open until the answer is "
    "given. The owner reads the list to see what the agent is on. The TaskUpdate must come back before the next "
    "call: never in the same parallel batch as it"
)


def working(session: str, tasks: Path | tuple[Path, ...] | None) -> str | None:
    """Why no item says what the agent does now, or None: none in progress, or the one in progress is stale or covers
    an ask of several parts (`ask_parts.py`). Raises whatever the list reader raises, its import included."""
    from ask_parts import refusal  # noqa: PLC0415 - imported here so a reader broken on import is caught
    from keep_going import TASKS, open_items, session_folder  # noqa: PLC0415 - the same

    listed = TASKS if tasks is None else tasks
    if not any(item.get("status") == "in_progress" for item in open_items(session, listed, marks_hold=True)):
        return held_hint(open_items(session, listed)) + NONE
    return refusal(session, session_folder(session, listed), time.time())


def held_hint(items: list[dict[str, Json]]) -> str:
    """What to say of an item set in progress while its metadata still holds it (an old `paused` or `waiting`): it
    does not count as work until the hold is taken off, and the refusal would otherwise not say why."""
    for item in items:
        meta = item.get("metadata")
        hold = next((key for key in ("paused", "waiting") if isinstance(meta, dict) and meta.get(key)), None)
        if item.get("status") == "in_progress" and hold:
            fix = f'TaskUpdate it with metadata {{"{hold}": null}}'
            return f"#{item.get('id')} is in progress but its metadata holds it ({hold}): {fix}. "
    return ""


def decide(event: dict[str, Json], tasks: Path | tuple[Path, ...] | None = None) -> str | None:
    """Why the call is refused, or None when an item is in progress or the call is free."""
    session = event.get("session_id")
    if event.get("tool_name") in FREE or event.get("agent_id") or not isinstance(session, str):
        return None
    try:
        return working(session, tasks)
    except Exception as error:  # noqa: BLE001 - a broken list reader must not lock the agent out of repairing it
        broken = f"the session task list cannot be read ({type(error).__name__}: {error}): repair the checks first"
        return None if event.get("tool_name") in REPAIR else broken


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
