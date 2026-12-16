# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""No command destroys a database, and no hand-made change reaches one that is not the local development one.

A Claude Code PreToolUse hook on Bash and on the Supabase MCP tools (`mcp__.*[Ss]upabase.*`, `.claude/settings.json`),
level deny, no ask, not even with the owner's yes. It refuses

- a command that destroys a database, local or not: `supabase db reset`, `supabase stop --no-backup`; `docker volume
  rm` or `prune`, `docker compose down -v` / `--volumes`, `docker system prune --volumes` (the database's volume goes
  with them); `dropdb`; `psql` sent `DROP DATABASE`, `DROP SCHEMA`, `DROP TABLE` or `TRUNCATE` (in `-c`, a
  here-document or a pipe into it);
- a hand-made change (a write, a migration, a schema change, a delete) to a database that is not the local
  development one (127.0.0.1:63222, `database_targets.py`), from the shell or through a Supabase MCP tool
  (`database_production.py`). An unknown target counts as production. Reads pass: `SELECT`, `\\d`, `list_tables`,
  logs, advisors.

Experiments run on a `pg_dump` copy restored into a database of their own on the local stack; production data
changes only through a script or a use case committed in the repository, its `--dry-run` run first, then run as
written (`.claude/rules/database.md`). Such a script is run by its path, which the guard does not look into. The
line is split into simple commands (`shell_commands.py`), so `cd x && ...` and quoting
do not hide one.

    python scripts/checks/database_guard.py hook
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

from calls import bash_command, denying, main_of
from database_production import shell_changes, tool_changes, wrapped
from database_targets import moved_elsewhere
from parsing import Json
from repo import ROOT
from shell_commands import Command, commands

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

DESTRUCTIVE_SQL = re.compile(r"\bdrop\s+(?:database|schema|table)\b|\btruncate\b", re.IGNORECASE)
WHY = (
    "destroys a database, and the local one holds the owner's live data: experiment on a pg_dump copy restored into "
    "a database of its own (.claude/rules/database.md)"
)
WHY_PRODUCTION = (
    "changes by hand a database that is not the local development one (127.0.0.1:63222), or one the guard cannot "
    "name: production data changes only through a script or use case committed in the repository, its --dry-run run "
    "first, never by hand, not even with the owner's yes (.claude/rules/database.md)"
)


def after(words: list[str], name: str) -> list[str]:
    """The words after the program `name` (`npx supabase db reset` gives `db reset`), or [] when it is absent."""
    return words[words.index(name) + 1 :] if name in words else []


def docker_wipes(args: list[str]) -> bool:
    """Does a docker command remove volumes?"""
    volumes = {"-v", "--volumes"} & set(args)
    return (
        args[:2] in (["volume", "rm"], ["volume", "prune"])
        or ("compose" in args and "down" in args and bool(volumes))
        or (args[:2] == ["system", "prune"] and bool(volumes))
    )


def destroys(command: Command, line: str) -> bool:
    """Does this simple command destroy a database?"""
    words = command.words
    supabase = after(words, "supabase")
    if supabase[:2] == ["db", "reset"] or (supabase[:1] == ["stop"] and "--no-backup" in supabase):
        return True
    if "dropdb" in words or ("docker" in words and docker_wipes(after(words, "docker"))):
        return True
    return "psql" in words and bool(DESTRUCTIVE_SQL.search(" ".join([*words, command.fed, line])))


def shell_reason(line: str, root: Path) -> str | None:
    """The reason to refuse a command line that destroys a database or changes production by hand, else None."""
    found = commands(line, root)
    moved = moved_elsewhere([command.words for command in found], os.environ)
    for index, command in enumerate(found):
        source = found[index - 1] if index and command.before == "|" else None
        shown = f"`{' '.join(command.words)[:120]}`"
        if destroys(command, line):
            return f"{shown} {WHY}"
        if shell_changes(command, source, moved=moved):
            return f"{shown} {WHY_PRODUCTION}"
        inner = next(filter(None, (shell_reason(text, root) for text in wrapped(command))), None)
        if inner is not None:
            return inner
    return None


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse a Bash or Supabase MCP call that destroys a database or changes production, else None."""
    tool = tool_changes(event)
    if tool is not None:
        return f"`{tool}` {WHY_PRODUCTION}"
    line = bash_command(event)
    return shell_reason(line, root) if line is not None else None


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
