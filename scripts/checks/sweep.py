"""A changed rule or guard leaves no stale twin: the old wording is searched for everywhere it may live.

When the answer's own writes (`this_answer.py`: a Write, Edit or MultiEdit, or a file a Bash command writes as
`shell_targets.py` reads it, never a path a command only mentions) touched an agent rule or a guard (`AGENTS.md`,
`CLAUDE.md`, `.claude/rules/`, `.claude/settings.json`, `scripts/checks/*.py`), the answer greps the old wording in
all of those places and `Docs/Quality.md`, fixes each twin, runs the checks' tests, and ends with a line
"Swept: <what was searched, what was fixed>".
"""

from __future__ import annotations

import re
from pathlib import Path

from calls import WRITES
from english import target
from guarded import matches
from repo import ROOT
from shell_commands import commands
from shell_targets import named, targets
from this_answer import Call, calls

RULED = ("AGENTS.md", "CLAUDE.md", ".claude/rules/**", ".claude/settings.json", "scripts/checks/*.py")
SWEPT = re.compile(r"^\W*Swept\s*:", re.IGNORECASE | re.MULTILINE)


def written(call: Call, root: Path) -> list[str | None]:
    """The files one call writes, relative to the repository (None outside it)."""
    if call.name in WRITES:
        return [target(call.tool_input, root)]
    line = call.tool_input.get("command") if call.name == "Bash" else None
    if not isinstance(line, str):
        return []
    return [item.relative for command in commands(line, root) for item in targets(command, named(command, root), root)]


def touched(transcript: Path, root: Path = ROOT) -> list[str]:
    """The rule and guard files the answer wrote, relative to the repository."""
    found = [path for call in calls(transcript) for path in written(call, root)]
    return sorted({path for path in found if path is not None and matches(path, RULED)})


def unswept(message: str, transcript: Path, root: Path = ROOT) -> str | None:
    """The nudge for a rule or guard changed without the sweep for its twins, or None."""
    found = touched(transcript, root)
    if not found or SWEPT.search(message):
        return None
    return (
        f"it changed {', '.join(found[:5])}: grep the old wording in AGENTS.md, CLAUDE.md, .claude/rules/, "
        "Docs/Quality.md, the hooks' docstrings and reasons in scripts/checks and the task file, fix every stale "
        'twin, run the checks\' tests, and end with "Swept: <what was searched, what was fixed>"'
    )
