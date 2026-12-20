# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A hand-made change to a database that is not the local development one, from the shell or a Supabase MCP tool.

- A PostgreSQL client that reaches production (`database_targets.py`): `pg_restore`, `createdb`, `createuser`,
  `dropuser`, `vacuumdb`, `reindexdb`, `clusterdb` always change it; `psql`, `pgcli` and `usql` change it when the
  SQL they are given changes it (`database_sql.py`) or the guard cannot read that SQL: a file (`-f`, `< file`), a
  pipe from anything but `echo`/`printf`, or no SQL at all (an interactive session). `pg_dump` only reads.
- The Supabase CLI aimed at a hosted target: `db push` (not `--dry-run`), `migration up`, `down`, `repair`,
  `squash`, `seed buckets`, `db query` that changes something (not `--read-only`, or SQL from `-f`), and the
  branch commands that create, delete, update or pause a branch.
- A Supabase MCP tool (any server whose name holds `supabase`): every tool but the reads (`list_*`, `get_*`,
  `search_*`, `show_*`, `query_logs`, `generate_typescript_types`) and `execute_sql` with SQL that only reads.
  The guard cannot tell which project a tool reaches, so every Supabase tool counts as production.

A committed script run by its path is not looked into: the way to change production is a script or a use case in
the repository, its `--dry-run` run first.

A `bash -c`/`sh -c`/`eval` wrapper is checked inside, and a local session that moves on (`\\c`, `\\connect`, `\\!`,
`\\o |`) counts as unknown.

Its limits, by design: it reads the command's text, so it stops plain and accidental writes, not a determined way
around them. Connection settings sourced from a file (`source prod.env && psql`), a program or SQL hidden behind a
variable, an alias or `$(...)`, a writer that is no PostgreSQL client (a Python or Node script made on the spot) and
a Supabase CLI command not listed above all pass it. Matching each would only lengthen the list; what covers them is
outside the text: auto mode's own check refuses any write to a production database whatever its form, Vikha has no
hosted database yet, and the hosted one (#235) keeps its credentials out of an agent's environment.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from itertools import pairwise
from pathlib import PurePosixPath

from database_sql import changes
from database_targets import REMOTE_RUNNERS, client_reach, names_hosted
from parsing import Json, firsts
from shell_commands import Command

CLIENTS = frozenset({"psql", "pgcli", "usql"})
WRITERS = frozenset({"pg_restore", "createdb", "createuser", "dropuser", "vacuumdb", "reindexdb", "clusterdb"})
SQL_OPTIONS = frozenset({"-c", "--command"})
FILE_OPTIONS = frozenset({"-f", "--file"})
READ_OPTIONS = frozenset(  # the only options a client may take against a database that is not the local one
    {"-h", "--host", "-p", "--port", "-U", "--username", "-d", "--dbname", "-c", "--command", "-w", "--no-password"}
    | {"-X", "--no-psqlrc", "-A", "--no-align", "-t", "--tuples-only", "-x", "--expanded", "-q", "--quiet", "--csv"}
    | {"-l", "--list", "-V", "--version", "--help", "-?"}
)
NO_SQL = frozenset({"-l", "--list", "-V", "--version", "--help", "-?"})
SQL_CLUSTER = re.compile(r"-[wXAtxq]+c")  # `-Atc`: flags that take no value, then `-c`, whose value is the next word
LITERALS = frozenset({"echo", "printf"})
PREFIXES = frozenset({"sudo", "env", "time", "nice", "nohup", "exec", "command"})  # they run the next word
READERS = frozenset({"echo", "printf", "which", "whereis", "type", "man", "grep", "rg", "cat", "ls", "head", "tail"})
SHELLS = frozenset({"bash", "sh", "zsh", "dash", "ksh"})
JUMPS = re.compile(r"\\(?:c(?:onnect)?\b|!|o\s*\|)")  # psql meta-commands that reach another server or program
CLI_CHANGES = frozenset(
    {
        ("db", "push"),
        ("db", "query"),
        ("migration", "up"),
        ("migration", "down"),
        ("migration", "repair"),
        ("migration", "squash"),
        ("seed", "buckets"),
    }
)
OPTION = re.compile(r"--?[\w-]+(?:=\S*)?")  # one option word, never one with a space or a line break in it
BRANCH_CHANGES = frozenset({"create", "delete", "update", "pause", "unpause"})
SUPABASE_TOOL = re.compile(r"^mcp__.*supabase.*__(\w+)$", re.IGNORECASE)
READ_TOOLS = re.compile(r"^(?:list|get|search|show|app_get|app_paginate)_|^(?:query_logs|generate_typescript_types)$")


@dataclass(frozen=True)
class Arguments:
    """A client's arguments: the SQL it is given in `-c`, the rest, whether it reads SQL from a file, and whether it
    takes an option outside `READ_OPTIONS` (a psql variable, a cluster `-qv`, an abbreviation `--var`), which the
    guard counts as SQL it cannot see."""

    sql: list[str]
    others: list[str]
    from_file: bool
    unknown_option: bool


def split(args: list[str]) -> Arguments:
    """Take the `-c`/`--command` values out of a client's arguments and note a `-f`/`--file`."""
    sql: list[str] = []
    others: list[str] = []
    taking = False
    for word in args:
        name, equals, value = word.partition("=")
        clustered = not taking and SQL_CLUSTER.fullmatch(word) is not None
        if taking:
            sql.append(word)
        elif equals and name in SQL_OPTIONS:
            sql.append(value)
        elif not clustered:
            others.append(word)
        taking = not taking and (word in SQL_OPTIONS or clustered)
    from_file = any(word.partition("=")[0] in FILE_OPTIONS for word in others)
    unknown_option = any(word.startswith("-") and word.partition("=")[0] not in READ_OPTIONS for word in others)
    return Arguments(sql=sql, others=others, from_file=from_file, unknown_option=unknown_option)


def leading(words: list[str]) -> int:
    """How many words come before the program: assignments, and `sudo`/`env`/`time`... with their options."""
    index = 0
    while index < len(words) and (
        ("=" in words[index] and not words[index].startswith("-"))
        or PurePosixPath(words[index]).name in PREFIXES
        or (index and words[index].startswith("-"))
    ):
        index += 1
    return index


def program(words: list[str]) -> int | None:
    """Where a PostgreSQL client stands in the words, or None. Any wrapper (`timeout`, `sudo -u x`, `xargs`, `docker
    exec`) still runs it, so the client counts wherever it stands; only a program that merely prints or looks up a
    name (`echo psql`, `which psql`, `grep psql`) does not run it."""
    start = leading(words)
    if start < len(words) and PurePosixPath(words[start]).name in READERS:
        return None
    return next((i for i, word in enumerate(words) if PurePosixPath(word).name in CLIENTS | WRITERS), None)


def unseen(command: Command, source: Command | None, arguments: Arguments) -> bool:
    """Does the client read SQL the guard cannot see: a file, a pipe from a program, stdin or a session?"""
    feeder = source.words[0] if source is not None and source.words else None
    if arguments.from_file or arguments.unknown_option or (source is not None and feeder not in LITERALS):
        return True
    given = [*arguments.sql, command.fed, *(source.words[1:] if source is not None else [])]
    return not "".join(given).strip() and not NO_SQL & set(arguments.others)


def reaches_local(words: list[str], index: int, *, moved: bool) -> bool:
    """Does the PostgreSQL program at `index` (a client, `dropdb`...) reach the local development database and nothing
    else? `moved` says a connection setting elsewhere on the line or in the environment may send it elsewhere."""
    name = PurePosixPath(words[index]).name
    return not moved and client_reach(words[:index], split(words[index + 1 :]).others, name).is_local()


def client_changes(command: Command, source: Command | None, *, moved: bool = False) -> bool:
    """Does a PostgreSQL client change a database that is not the local one? `source` feeds it through a pipe;
    `moved` says a connection setting set earlier on the line or in the environment may send it elsewhere."""
    index = program(command.words)
    if index is None:
        return False
    words = command.words
    arguments = split(words[index + 1 :])
    fed = source.words[1:] if source is not None else []
    if reaches_local(words, index, moved=moved):
        return bool(JUMPS.search(" ".join([*arguments.sql, command.fed, *fed])))  # a local session that moves on
    if PurePosixPath(words[index]).name in WRITERS:
        return True
    return unseen(command, source, arguments) or changes(" ".join([*arguments.sql, command.fed, *fed]))


def cli_changes(words: list[str]) -> bool:
    """Does a Supabase CLI command change a hosted project?"""
    names = [PurePosixPath(word).name.partition("@")[0] for word in words]  # npx supabase@latest, a full path
    args = words[names.index("supabase") + 1 :] if "supabase" in names else []
    pairs = set(pairwise(args))
    if any(pair[0] == "branches" and pair[1] in BRANCH_CHANGES for pair in pairs):
        return True
    found = pairs & CLI_CHANGES
    if not found or not names_hosted(args):
        return False
    if ("db", "push") in found:
        return "--dry-run" not in args
    if ("db", "query") in found:
        from_file = any(word.partition("=")[0] in FILE_OPTIONS for word in args)
        sql = " ".join(word for word in args if not OPTION.fullmatch(word))  # SQL may start with `--` or `-`
        return "--read-only" not in args and (from_file or changes(sql))
    return True


def wrapped(command: Command) -> list[str]:
    """The command lines a shell runs from its `-c` text or an `eval` its arguments, so they are checked too; a line
    handed to another machine (`ssh host 'psql ...'`) is checked after the runner's name, so its target is unknown."""
    words = command.words
    name = PurePosixPath(words[0]).name if words else ""
    start = leading(words)
    reads = start < len(words) and PurePosixPath(words[start]).name in READERS  # `grep 'ssh host'` runs nothing
    at = next((i for i, word in enumerate(words) if PurePosixPath(word).name in REMOTE_RUNNERS), None)
    runner = "" if reads or at is None else PurePosixPath(words[at]).name
    remote = [f"{runner} {word}" for word in words[(at or 0) + 1 :] if " " in word] if runner else []
    shell = [words[words.index("-c") + 1]] if name in SHELLS and "-c" in words[:-1] else []
    return [*remote, *shell, *([" ".join(words[1:])] if name == "eval" else [])]


def shell_changes(command: Command, source: Command | None, *, moved: bool = False) -> bool:
    """Does one simple command change a database that is not the local development one by hand?"""
    return client_changes(command, source, moved=moved) or cli_changes(command.words)


def tool_changes(event: dict[str, Json]) -> str | None:
    """The Supabase MCP tool a call runs when it may change a project, else None."""
    name = event.get("tool_name")
    found = firsts(SUPABASE_TOOL, name) if isinstance(name, str) else []
    if not found or READ_TOOLS.search(found[0]):
        return None
    tool_input = event.get("tool_input")
    query = tool_input.get("query") if isinstance(tool_input, dict) else None
    reads = found[0] == "execute_sql" and isinstance(query, str) and not changes(query)
    return None if reads else str(name)
