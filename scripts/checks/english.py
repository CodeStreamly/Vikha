# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""English only: no Cyrillic (Russian, Ukrainian or any other) anywhere in the repository.

Code, comments, docstrings, TSDoc, tests, task files, rules and docs are all written in English. Text the product
shows in other languages comes from the design system's own drop (apps/gantt/design-system/), which is the
designer's and is left out. Two ways to run it:

- `uv run python scripts/checks/english.py` reads every file git tracks or would track and fails on any Cyrillic
  letter (the quality stage `english`).
- `english.py hook` is the same check as a Claude Code PreToolUse hook on Write, Edit, MultiEdit and NotebookEdit: it
  reads the tool call from stdin and refuses one that would put Cyrillic into a file of this repository.
  `.claude/settings.json` does not wire it: hooks are few (`.claude/rules/agents/hooks.md`), and the stage holds this.

Detection is by Unicode block, written as code points, so this file holds no Cyrillic itself.
"""

from __future__ import annotations

import sys
from collections.abc import Callable
from pathlib import Path

from guarded import relative
from parsing import Json, deny, parse_json, stdin_text
from repo import ROOT, scan, text_of

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

# Cyrillic, Cyrillic Supplement, Cyrillic Extended-A/B/C/D.
BLOCKS: tuple[tuple[int, int], ...] = (
    (0x0400, 0x04FF),
    (0x0500, 0x052F),
    (0x2DE0, 0x2DFF),
    (0xA640, 0xA69F),
    (0x1C80, 0x1C8F),
    (0x1E030, 0x1E08F),
)
EXCLUDED: tuple[str, ...] = ("apps/gantt/design-system/",)
TOOLS = frozenset({"Write", "Edit", "MultiEdit", "NotebookEdit"})


def is_cyrillic(ch: str) -> bool:
    code = ord(ch)
    return any(low <= code <= high for low, high in BLOCKS)


def excluded(relative: str) -> bool:
    return relative.startswith(EXCLUDED)


def findings(path: Path, root: Path = ROOT) -> list[str]:
    relative = path.relative_to(root).as_posix()
    if excluded(relative):
        return []
    text = text_of(path)
    if text is None:
        return []
    return [
        f"{relative}:{row}: {line.strip()[:120]}"
        for row, line in enumerate(text.splitlines(), 1)
        if any(is_cyrillic(ch) for ch in line)
    ]


def check() -> int:
    return scan(findings, "lines with Cyrillic (English only)")


def written_text(tool_input: dict[str, Json]) -> str:
    """Everything the call would write: Write's content, Edit's new_string, MultiEdit's edits, a notebook cell."""
    parts = [tool_input.get("content"), tool_input.get("new_string"), tool_input.get("new_source")]
    edits = tool_input.get("edits")
    if isinstance(edits, list):
        parts += [e.get("new_string") for e in edits if isinstance(e, dict)]
    return "\n".join(p for p in parts if isinstance(p, str))


def target(tool_input: dict[str, Json], root: Path) -> str | None:
    """The path relative to the repository as the disk spells it (`guarded.relative`), or None for one outside it."""
    raw = tool_input.get("file_path") or tool_input.get("notebook_path")
    return relative(raw, root) if isinstance(raw, str) and raw else None


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse the tool call, or None to let it through."""
    tool_input = event.get("tool_input")
    if event.get("tool_name") not in TOOLS or not isinstance(tool_input, dict):
        return None
    relative = target(tool_input, root)
    if relative is None or excluded(relative):
        return None
    if not any(is_cyrillic(ch) for ch in written_text(tool_input)):
        return None
    return (
        f"Cyrillic in {relative}. This repository is English only: code, comments, docstrings, TSDoc, tests, "
        "tasks, rules and docs. No Russian, no Ukrainian. Write it in English."
    )


def hook(stdin: str, decider: Callable[[dict[str, Json]], str | None] | None = None) -> int:
    """A PreToolUse hook over a Write or Edit call: deny it when `decider` (this file's `decide`) gives a reason."""
    event = parse_json(stdin)
    reason = (decider or decide)(event) if isinstance(event, dict) else None
    if reason is None:
        return 0
    print(deny(reason))
    return 0


def main(argv: list[str]) -> int:
    if argv[1:] == ["hook"]:
        return hook(stdin_text())
    return check()


if __name__ == "__main__":
    sys.exit(main(sys.argv))
