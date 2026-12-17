# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Only the local development database may be wiped or changed by hand; every other one is left alone.

A Claude Code PreToolUse hook on Bash and on the Supabase MCP tools (`mcp__.*[Ss]upabase.*`, `.claude/settings.json`),
level deny, no ask, not even with the owner's yes. The local development database (127.0.0.1:63222, the stack
`vikha-dev`) holds only invented data that `bash scripts/seed.sh` loads again, so anything goes there, a reset
included, once the command names it: `supabase db reset` and `supabase stop --no-backup` with `--workdir` ending in
apps/gantt (a reset also with `--db-url` to 127.0.0.1:63222), never `--all` or another project's id, since other
projects' stacks run on the same machine. It refuses

- a command that destroys any other database, or one it cannot name: `supabase db reset` or `stop --no-backup`
  that does not name the stack as above;
  `docker volume rm` of a volume outside the stack `vikha-dev`, `docker volume prune`, `docker compose down -v` /
  `--volumes`, `docker system prune --volumes` (a team's copy's volume may go with them); `dropdb`; `psql` sent
  `DROP DATABASE`, `DROP SCHEMA`, `DROP TABLE` or `TRUNCATE` (in `-c`, a here-document or a pipe into it);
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
from pathlib import Path, PurePosixPath

from calls import bash_command, denying, main_of
from database_production import program, reaches_local, shell_changes, tool_changes, wrapped
from database_targets import moved_elsewhere, names_hosted
from parsing import Json
from repo import ROOT
from shell_commands import Command, commands

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

DESTRUCTIVE_SQL = re.compile(r"\bdrop\s+(?:database|schema|table)\b|\btruncate\b", re.IGNORECASE)
LOCAL_STACK = "_vikha-dev"  # the local development stack's Docker volumes: supabase_db_vikha-dev, ...
WHY = (
    "destroys a database that is not the local development one (127.0.0.1:63222, the stack `vikha-dev`), or one the "
    "guard cannot name: a team's data is never wiped by hand (.claude/rules/database.md)"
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


def local_volumes(args: list[str]) -> bool:
    """Does `docker volume rm` name only volumes of the local development stack (`supabase_*_vikha-dev`)?"""
    names = [word for word in args[2:] if not word.startswith("-")]
    return args[:2] == ["volume", "rm"] and bool(names) and all(name.endswith(LOCAL_STACK) for name in names)


def values(args: list[str], name: str) -> list[str]:
    """Every value of `--name value` and `--name=value` in a command's arguments, in order."""
    found: list[str] = []
    for index, word in enumerate(args):
        key, equals, value = word.partition("=")
        if key == name:
            found.append(value if equals else (args[index + 1] if index + 1 < len(args) else ""))
    return found


def switched_on(args: list[str], name: str) -> bool:
    """Is a boolean flag on, written as the CLI's flag parser takes it: `--name`, `--name=true`, anything but
    `--name=false`?"""
    return any(word == name or (word.startswith(f"{name}=") and word != f"{name}=false") for word in args)


def names_the_stack(args: list[str], *, by_url: bool) -> bool:
    """Does a Supabase CLI command name the local development stack and it alone? Its folder (`--workdir` ending in
    apps/gantt) or, when `by_url` (a reset, which goes where `--db-url` says), the database itself; never `--all`,
    never another project's id, never a flag given twice (the CLI takes the last, a reader may take the first). The
    folder a bare command runs in is not seen, so a bare command names nothing."""
    workdirs, projects = values(args, "--workdir"), values(args, "--project-id")
    if len(workdirs) > 1 or len(projects) > 1 or switched_on(args, "--all"):
        return False
    named = any(PurePosixPath(workdir).parts[-2:] == ("apps", "gantt") for workdir in workdirs)
    named = named or (by_url and bool(values(args, "--db-url")))  # names_hosted refuses any URL elsewhere
    return named and projects in ([], [LOCAL_STACK.removeprefix("_")])


def supabase_wipes(args: list[str]) -> bool | None:
    """Does a Supabase CLI command wipe a database other than the local development one; None when it wipes none."""
    if args[:2] == ["db", "reset"]:
        return names_hosted(args) or not names_the_stack(args, by_url=True)
    if args[:1] == ["stop"] and switched_on(args, "--no-backup"):
        return not names_the_stack(args, by_url=False)
    return None


def destroys(command: Command, line: str, *, moved: bool) -> bool:
    """Does this simple command destroy a database other than the local development one?"""
    words = command.words
    wipes_stack = supabase_wipes(after(words, "supabase"))
    if wipes_stack is not None:
        return wipes_stack
    docker = after(words, "docker")
    if docker_wipes(docker):
        return not local_volumes(docker)
    if "dropdb" in words:
        return not reaches_local(words, words.index("dropdb"), moved=moved)
    index = program(words)
    wipes = index is not None and bool(DESTRUCTIVE_SQL.search(" ".join([*words, command.fed, line])))
    return wipes and not reaches_local(words, index or 0, moved=moved)


def shell_reason(line: str, root: Path) -> str | None:
    """The reason to refuse a command line that destroys a database or changes production by hand, else None."""
    found = commands(line, root)
    moved = moved_elsewhere([command.words for command in found], os.environ)
    for index, command in enumerate(found):
        source = found[index - 1] if index and command.before == "|" else None
        shown = f"`{' '.join(command.words)[:120]}`"
        if destroys(command, line, moved=moved):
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
