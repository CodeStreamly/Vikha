"""No command destroys a database: the local one holds the owner's live data, a production one everyone's.

A Claude Code PreToolUse hook on Bash (`.claude/settings.json`), level deny, no ask. It refuses a command line
holding

- `supabase db reset` or `supabase stop --no-backup`;
- `docker volume rm` or `docker volume prune`, `docker compose down -v` / `--volumes`, `docker system prune
  --volumes`: the database's volume goes with them;
- `dropdb`;
- `psql` sent `DROP DATABASE`, `DROP SCHEMA`, `DROP TABLE` or `TRUNCATE` (in `-c`, a here-document or a pipe into it).

Experiments run on a `pg_dump` copy restored into a database of their own (`.claude/rules/database.md`). The line is
split into simple commands as the shell guard splits it (`shell_commands.py`), so `cd x && ...` and quoting do not
hide one.

    python scripts/checks/database_guard.py hook
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from calls import bash_command, denying, main_of
from parsing import Json
from repo import ROOT
from shell_commands import Command, commands

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

DESTRUCTIVE_SQL = re.compile(r"\bdrop\s+(?:database|schema|table)\b|\btruncate\b", re.IGNORECASE)
WHY = (
    "destroys a database, and the local one holds the owner's live data: experiment on a pg_dump copy restored into "
    "a database of its own (.claude/rules/database.md)"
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


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse a Bash call that destroys a database, else None."""
    line = bash_command(event)
    if line is None:
        return None
    found = next((c for c in commands(line, root) if destroys(c, line)), None)
    return f"`{' '.join(found.words)[:120]}` {WHY}" if found is not None else None


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
