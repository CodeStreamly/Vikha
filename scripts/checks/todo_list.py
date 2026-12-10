"""An answer that changes files keeps the session's task list in step: the owner sees the work, not a wall of text.

Work is a call that writes (Write, Edit, MultiEdit, NotebookEdit) or a Bash line that commits (`git commit`). An
answer with work and no TaskCreate, TaskUpdate or TodoWrite call is blocked once by the Stop hook
(`session_facts.py stop`), whatever the language of the answer: the check reads calls, never words. The owner asked
for it on 10 Dec 2026: the list is kept by the agent, not by his reminders.
"""

from __future__ import annotations

import re
from pathlib import Path

from this_answer import calls

WRITES = frozenset({"Write", "Edit", "MultiEdit", "NotebookEdit"})
LISTS = frozenset({"TaskCreate", "TaskUpdate", "TodoWrite"})
COMMIT = re.compile(r"\bgit\s+(?:-C\s+\S+\s+)?commit\b")
FINDING = (
    "this answer changed files but not the task list: TaskCreate one concrete item per piece of work the owner "
    "asked for (what, not '1 of 4'), a new ask added at the end and done in its turn without dropping the item in "
    "progress, and TaskUpdate the ones now in progress or done"
)


def untracked(transcript: Path) -> list[str]:
    """One finding when the answer did work and touched no task list."""
    made = calls(transcript)
    names = {call.name for call in made}
    commits = any(
        call.name == "Bash" and isinstance(line := call.tool_input.get("command"), str) and COMMIT.search(line)
        for call in made
    )
    worked = bool(names & WRITES) or commits
    return [FINDING] if worked and not names & LISTS else []
