# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What Claude Code's settings files say of our scripts: which run outside the sandbox, and which edits ask first."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from parsing import firsts
from pydantic import TypeAdapter

SCRIPT = re.compile(r"\bscripts/checks/(\w+)\.py\b")


class Permissions(TypedDict, total=False):
    ask: list[str]


class Sandbox(TypedDict, total=False):
    excludedCommands: list[str]


class Settings(TypedDict, total=False):
    permissions: Permissions
    sandbox: Sandbox


@dataclass(frozen=True)
class Unsandboxed:
    """The scripts of `scripts/checks/` that the excluded commands name, and the rules that ask before a call."""

    scripts: frozenset[str]
    ask: frozenset[str]


def unsandboxed(shared: Path, local: Path) -> Unsandboxed:
    """What the shared settings file and this machine's own one say together; the local one may be absent, and
    either may lack any key."""
    files = [shared, local] if local.exists() else [shared]
    settings = [TypeAdapter(Settings).validate_json(path.read_bytes()) for path in files]
    commands = [command for each in settings for command in each.get("sandbox", {}).get("excludedCommands", [])]
    return Unsandboxed(
        scripts=frozenset(name for command in commands for name in firsts(SCRIPT, command)),
        ask=frozenset(rule for each in settings for rule in each.get("permissions", {}).get("ask", [])),
    )
