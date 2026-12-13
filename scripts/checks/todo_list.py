"""An answer that changes files keeps the session's task list in step: the owner sees the work, not a wall of text.

Work is a call that writes (Write, Edit, MultiEdit, NotebookEdit; not a temporary file, not memory in a
Claude Code config folder: `CLAUDE_CONFIG_DIR`'s, then ~/.claude) or a Bash line that commits (`git commit`). An
answer with work and no TaskCreate, TaskUpdate or TodoWrite call is blocked once by the Stop hook
(`session_facts.py stop`), whatever the language of the answer: the check reads calls, never words. The owner asked
for it on 10 Dec 2026: the list is kept by the agent, not by his reminders.

@refactor No hook runs this check: the shared core agents-core holds it. The owner removes the file by hand (a
guard file is refused to agents).
"""

from __future__ import annotations

import re
from pathlib import Path

from claude_config import config_dirs
from this_answer import calls

WRITES = frozenset({"Write", "Edit", "MultiEdit", "NotebookEdit"})
LISTS = frozenset({"TaskCreate", "TaskUpdate", "TodoWrite"})
SCRATCH = ("/tmp/", "/private/tmp/", "/var/folders/")  # noqa: S108 - paths matched, nothing is written there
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
    writes = any(call.name in WRITES and not scratch(call.tool_input.get("file_path")) for call in made)
    return [FINDING] if (writes or commits) and not names & LISTS else []


def scratch(path: object) -> bool:
    """A write outside the work: a temporary file, or Claude Code's own memory and settings in a config folder."""
    if not isinstance(path, str):
        return False
    resolved = Path(path).expanduser()
    return any(resolved.is_relative_to(folder) for folder in config_dirs()) or str(resolved).startswith(SCRATCH)
