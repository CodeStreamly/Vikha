# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The files that hold the gates, and how the folder a command names is read.

- `GUARDS`: the files that hold the gates (the hooks, the checks, the stage runner, git's hooks, the lint configs).
  The Bash sandbox keeps every command out of them; which of them ask the person before the Edit tool changes one
  is `.claude/settings.json` → `permissions.ask` (`tests/test_settings.py` pins it against this list).
- `APPROVALS`: the owner's file, written by hand only (`permissions.deny`).

A leading tilde is read as bash reads it (`expanded`); one it cannot read (`~-`, an unknown user) is never guessed.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

from parsing import substitute

APPROVALS = ".claude/approved-weakenings.json"  # the owner's, by hand only (`permissions.deny`)
KNOWN = re.compile(r"\$(?:PWD|HOME)\b|\$\{(?:PWD|HOME)(?::?[-=][^}]*)?\}")  # the variables a hook can read itself
VARIABLE = re.compile(r"[$`]")
GUARDS = (
    ".claude/settings.json",
    ".githooks/**",
    "scripts/quality.sh",
    "scripts/setup.sh",
    "scripts/checks/*.py",
    "scripts/checks/*.sh",
    "scripts/checks/*.json",
    "scripts/checks/pytest.ini",
    "scripts/checks/.coveragerc",
    "apps/gantt/web/lint/**",
    "apps/gantt/server/test/architecture/**",
    "**/eslint.config.*",
    "**/tsconfig*.json",
    "**/tsdoc.json",
    "**/.coveragerc",
    "**/pytest.ini",
    "**/stryker*.json",
    "**/stryker*.config.*",
    "**/vitest.config.*",
    "**/.dependency-cruiser.cjs",
    ".jscpd*.json",
    ".fallowrc.json",
    ".prettierignore",
)


def expanded(raw: str, cwd: Path) -> str | None:
    """`raw` with its leading tilde read as bash reads it: `~` and `~name` a home folder, `~+` the folder the command
    runs in; None when it cannot be read (`~-`, the shell's last folder, or a user the system does not know)."""
    if not raw.startswith("~"):
        return raw
    if raw == "~+" or raw.startswith("~+/"):
        return str(cwd) + raw[2:]
    home = os.path.expanduser(raw)  # noqa: PTH111 - Path.expanduser raises on a user the system does not know
    return None if home.startswith("~") else home


def known(raw: str, cwd: Path) -> str:
    """`raw` with `$HOME` and `$PWD` read: the home folder and the folder the command runs in, also braced and with
    a default (`${HOME:-x}`, `${PWD-x}`), which is not used when the variable is set."""

    def value(name: str) -> str:
        return str(cwd) if "PWD" in name[:6] else expanded("~", cwd) or "~"

    return substitute(KNOWN, raw, value)


def folder_of(where: str | None, cwd: Path) -> Path | None:
    """The folder a git command runs in (`git -C <where>`), or None when it cannot be told (`~-`, `~+` after a `cd`,
    a user the system does not know, a variable or a substitution): the caller judges it as one in its repository."""
    if where is None:
        return cwd
    spelled = known(where, cwd)
    home = None if where.startswith("~+") or VARIABLE.search(spelled) else expanded(spelled, cwd)
    return None if home is None else cwd / home


def main_copy(root: Path) -> Path:
    """The repository's main copy: a worktree's hook guards the main copy's files as its own."""
    return root.parents[2] if root.parent.name == "worktrees" and root.parent.parent.name == ".claude" else root
