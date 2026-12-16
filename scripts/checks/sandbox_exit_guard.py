# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A command that runs outside Claude Code's sandbox runs only from the repository's own root.

`.claude/settings.json` → `sandbox.excludedCommands` lists the exact commands that leave the sandbox:
`bash scripts/quality.sh`, `.venv/bin/python scripts/checks/tasks_pull.py`, `docker compose -f apps/gantt/...` and the
rest. Their paths are relative, so typed in another folder (one the agent filled with a `scripts/quality.sh` of its
own) they would run that folder's code without the sandbox. This PreToolUse hook on Bash refuses such a command
unless the folder it runs in is the root of this repository's main copy, whose files the sandbox protects. A command
that is not on the list stays in the sandbox and is not this hook's.

    python scripts/checks/sandbox_exit_guard.py hook
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from calls import bash_command, denying, main_of
from parsing import Json, parse_json
from repo import ROOT
from shell_commands import commands

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
SETTINGS = Path(".claude/settings.json")


def excluded(root: Path) -> list[re.Pattern[str]]:
    """The settings' excluded commands as patterns over a command's words joined by spaces; `*` is any text."""
    settings = parse_json((root / SETTINGS).read_text(encoding="utf-8"))
    sandbox = settings.get("sandbox") if isinstance(settings, dict) else None
    listed = sandbox.get("excludedCommands") if isinstance(sandbox, dict) else None
    rules = [rule for rule in listed if isinstance(rule, str)] if isinstance(listed, list) else []
    return [re.compile(".*".join(re.escape(part) for part in rule.split("*")), re.DOTALL) for rule in rules]


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse a command that leaves the sandbox from a folder other than the root, else None. The line
    is judged as the shell reads it (`shell_commands.py`): quoted text cannot hide a command, and a line of several
    commands that holds an excluded one is refused whatever the folder."""
    command, cwd = bash_command(event), event.get("cwd")
    if command is None:
        return None
    patterns, here = excluded(root), Path(cwd) if isinstance(cwd, str) else root
    parts = [" ".join(part.words) for part in commands(command, here)]
    if not any(pattern.fullmatch(part) for part in parts for pattern in patterns):
        return None
    if len(parts) > 1:
        return f"`{command.strip()}` holds a command that runs outside the sandbox; run that command alone"
    if isinstance(cwd, str) and Path(cwd).resolve() == root.resolve():
        return None
    return (
        f"`{command.strip()}` runs outside the sandbox, so it runs only from the repository's root ({root}); "
        "`cd` there first, in its own call"
    )


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
