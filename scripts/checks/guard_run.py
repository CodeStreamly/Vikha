# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Runs a hook script so that a guard that crashes never locks the agent out of repairing it.

Every Python hook in `.claude/settings.json` is started through this launcher. The PreToolUse guards run with
`"onFailure": "block"`, so a guard that crashes blocks the call; a guard that crashes on import (a half-edited shared
module such as `calls.py`, `parsing.py` or `claude_config.py`) would block every call, the Edit that could repair it
included. When the script raises on a PreToolUse call, this launcher lets through only Read, Edit, Write and MultiEdit
of a Python file under `scripts/checks/` (not a config that holds a threshold) and blocks everything else with the
traceback (exit 2). On any other event the
crash goes on as before. It imports nothing of the checks and reads the event with plain string search, so a broken
check cannot break it.

    python scripts/checks/guard_run.py scripts/checks/<hook>.py <mode>     the event on stdin, as the hook gets it
"""

from __future__ import annotations

import io
import os
import runpy
import sys
import traceback
from pathlib import Path

CHECKS = Path(__file__).resolve().parent
REPAIR = ("Read", "Edit", "Write", "MultiEdit")


def field(text: str, key: str) -> str:
    """The first string value of `key` in the event's JSON text, "" when there is none."""
    start = text.find(f'"{key}"')
    rest = text[start + len(key) + 2 :].lstrip() if start >= 0 else ""
    rest = rest[1:].lstrip() if rest.startswith(":") else ""
    if not rest.startswith('"'):
        return ""
    value, escaped = [], False
    for char in rest[1:]:
        if char == '"' and not escaped:
            break
        escaped = char == "\\" and not escaped
        value.append("" if escaped else char)
    return "".join(value)


def repairs(text: str) -> bool:
    """Does the call only read or write a file of the checks?"""
    path = Path(field(text, "file_path") or "none").resolve()  # only code: a config holding thresholds stays guarded
    return field(text, "tool_name") in REPAIR and path.suffix == ".py" and path.is_relative_to(CHECKS)


def event_text(fd: int = 0) -> str:
    """All of the event from a file descriptor (typeshed types `sys.stdin` as possibly `Any`)."""
    chunks = []
    while chunk := os.read(fd, 65536):
        chunks.append(chunk)
    return b"".join(chunks).decode("utf-8", errors="replace")


def main(argv: list[str], fd: int = 0) -> int:
    """Run the hook script named in argv[1] with the rest of argv and the event read from `fd`."""
    text = event_text(fd)
    sys.argv, sys.stdin = argv[1:], io.StringIO(text)
    try:
        runpy.run_path(argv[1], run_name="__main__")
    except SystemExit:
        raise
    except Exception:
        if field(text, "hook_event_name") != "PreToolUse":
            raise
        if repairs(text):
            return 0
        print(
            f"the guard {Path(argv[1]).name} crashed; only Read and Edit of scripts/checks pass until it is "
            f"repaired:\n{traceback.format_exc()}",
            file=sys.stderr,
        )
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
