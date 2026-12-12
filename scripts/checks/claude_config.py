"""Where Claude Code keeps its own files, and what a `claude -p` a check starts must not inherit.

Shared by the checks that tell Claude Code's own memory and settings from the work (`todo_list.py`,
`memory_hint.py`) and by the one that starts a child run (`prompt_eval.py`).
"""

from __future__ import annotations

import os
from pathlib import Path

# What a `claude -p` a check starts must not inherit: the nesting mark, and the session's shared task list
CHILD_DROPS = frozenset({"CLAUDECODE", "CLAUDE_CODE_TASK_LIST_ID"})


def config_dirs(env: dict[str, str] | None = None) -> tuple[Path, ...]:
    """Claude Code's config folders: the one `CLAUDE_CONFIG_DIR` names (another account's), then `~/.claude`."""
    named = (os.environ if env is None else env).get("CLAUDE_CONFIG_DIR", "")
    home = Path.home() / ".claude"
    first = Path(named).expanduser() if named else home
    return (first, home) if first != home else (home,)
