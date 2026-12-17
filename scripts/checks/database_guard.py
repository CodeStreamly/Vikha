# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Only the local development database may be wiped or changed by hand; every other one is left alone.

A Claude Code PreToolUse hook on Bash and on the Supabase MCP tools (`mcp__.*[Ss]upabase.*`, `.claude/settings.json`),
level deny, no ask, not even with the owner's yes. The local development database (127.0.0.1:63222, the stack
`vikha-dev`) holds only invented data that `bash scripts/seed.sh` loads again, so anything goes there, a reset
included, once the command names it: `supabase db reset` and `supabase stop --no-backup` with `--workdir` that is
this repository's apps/gantt where the command runs (a reset also with `--db-url` to 127.0.0.1:63222), never `--all`,
another project's id or a `SUPABASE_*` setting, since other projects' stacks run on the same machine. It refuses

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
from collections.abc import Mapping
from dataclasses import dataclass, replace
from pathlib import Path, PurePosixPath

from calls import bash_command, denying, main_of
from database_production import program, reaches_local, shell_changes, tool_changes, wrapped
from database_targets import moved_elsewhere, names_hosted
from parsing import Json
from repo import ROOT
from shell_commands import Command, commands
from shell_quotes import SUBSTITUTION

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


HARMLESS_SUPABASE = frozenset({"SUPABASE_TELEMETRY_DISABLED"})


@dataclass(frozen=True)
class Elsewhere:
    """Settings on the line or in the hook's environment that may send a command to another database (`PG*`) or
    another Supabase project (`SUPABASE_*`, which the CLI reads for any flag not given), and the folder a command's
    relative path is read from: known only for the line's first command, since any before it may move the shell
    (`builtin cd`, `pushd`, a function) in ways a reader does not follow."""

    database: bool
    stack: bool
    folder: Path | None = None


def elsewhere(found: list[Command], environ: Mapping[str, str]) -> Elsewhere:
    """What on this line or in this environment may send a database command elsewhere."""
    lines = [command.words for command in found]
    named = [word.partition("=")[0] for words in lines for word in words if "=" in word]
    stack = any(name.startswith("SUPABASE_") and name not in HARMLESS_SUPABASE for name in [*named, *environ])
    return Elsewhere(database=moved_elsewhere(lines, environ), stack=stack)


def place(words: list[str], name: str) -> int | None:
    """Where the program `name` stands in the words, called by name, by path (`/usr/local/bin/supabase`) or with a
    version (`npx supabase@2`)."""
    found = (index for index, word in enumerate(words) if PurePosixPath(word).name.partition("@")[0] == name)
    return next(found, None)


def after(words: list[str], name: str) -> list[str]:
    """The words after the program `name` (`npx supabase db reset` gives `db reset`), or [] when it is absent."""
    index = place(words, name)
    return words[index + 1 :] if index is not None else []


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


def is_the_stack(workdir: str, cwd: Path | None) -> bool:
    """Is this folder this repository's apps/gantt, by its path and with no link on the way? Only for the first
    command of a line with no substitution (`cwd` known): before it nothing has moved the shell or changed the files.
    A `..` never counts: the system takes it after a link, a reader before."""
    path = Path(workdir)
    if ".." in path.parts or cwd is None:
        return False
    stack = ROOT / "apps" / "gantt"
    linked = (ROOT / "apps").is_symlink() or stack.is_symlink()  # a link may be swapped between the check and the run
    return not linked and Path(os.path.normpath(cwd / path)) == stack


def names_the_stack(args: list[str], cwd: Path | None, *, by_url: bool) -> bool:
    """Does a Supabase CLI command name the local development stack and it alone? Its folder (`--workdir`, this
    repository's apps/gantt, a relative one read from `cwd`) or, when `by_url` (a reset, which goes where `--db-url`
    says), the database itself; never `--all`, never another project's id, never a flag given twice (the CLI takes
    the last, a reader may take the first). The folder a bare command runs in is not seen, so it names nothing."""
    workdirs, projects = values(args, "--workdir"), values(args, "--project-id")
    if len(workdirs) > 1 or len(projects) > 1 or switched_on(args, "--all"):
        return False
    named = any(is_the_stack(workdir, cwd) for workdir in workdirs)
    named = named or (by_url and bool(values(args, "--db-url")))  # names_hosted refuses any URL elsewhere
    return named and projects in ([], [LOCAL_STACK.removeprefix("_")])


def supabase_wipes(args: list[str], cwd: Path | None) -> bool | None:
    """Does a Supabase CLI command wipe a database other than the local development one; None when it wipes none.
    The command is found wherever it stands among the words: global flags may come before and inside it (`supabase
    --debug db reset`, `supabase db --debug reset`)."""
    if "db" in args and "reset" in args[args.index("db") :]:  # flags may stand between them too
        return names_hosted(args) or not names_the_stack(args, cwd, by_url=True)
    if "stop" in args and switched_on(args, "--no-backup"):
        return not names_the_stack(args, cwd, by_url=False)
    return None


def destroys(command: Command, line: str, moved: Elsewhere) -> bool:
    """Does this simple command destroy a database other than the local development one?"""
    words = command.words
    wipes_stack = supabase_wipes(after(words, "supabase"), moved.folder)
    if wipes_stack is not None:
        return wipes_stack or moved.stack
    docker = after(words, "docker")
    if docker_wipes(docker):
        return not local_volumes(docker)
    dropdb = place(words, "dropdb")
    if dropdb is not None:
        return not reaches_local(words, dropdb, moved=moved.database)
    index = program(words)
    wipes = index is not None and bool(DESTRUCTIVE_SQL.search(" ".join([*words, command.fed, line])))
    return wipes and not reaches_local(words, index or 0, moved=moved.database)


def shell_reason(line: str, cwd: Path | None) -> str | None:
    """The reason to refuse a command line that destroys a database or changes production by hand, else None.
    `cwd` is where the line starts, None when an earlier command may have moved it or changed the files (a line
    wrapped inside a later command)."""
    found = commands(line, cwd or ROOT)
    moved = elsewhere(found, os.environ)
    for index, command in enumerate(found):
        source = found[index - 1] if index and command.before == "|" else None
        shown = f"`{' '.join(command.words)[:120]}`"
        first = command.cwd if index == 0 and cwd is not None and not SUBSTITUTION.search(line) else None
        if destroys(command, line, replace(moved, folder=first)):
            return f"{shown} {WHY}"
        if shell_changes(command, source, moved=moved.database):
            return f"{shown} {WHY_PRODUCTION}"
        inner = next(filter(None, (shell_reason(text, first) for text in wrapped(command))), None)
        if inner is not None:
            return inner
    return None


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse a Bash or Supabase MCP call that destroys a database or changes production, else None.
    A command runs where the session stands (the event's `cwd`), the repository's root when the event names none."""
    tool = tool_changes(event)
    if tool is not None:
        return f"`{tool}` {WHY_PRODUCTION}"
    line = bash_command(event)
    cwd = event.get("cwd")
    return shell_reason(line, Path(cwd) if isinstance(cwd, str) else root) if line is not None else None


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
