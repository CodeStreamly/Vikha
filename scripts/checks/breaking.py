# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Whether a diff is a breaking change: something a person who hosts Vikha must act on.

A change is breaking when the diff adds a name to an `.env.example` that already existed (a new example file, such
as one for another way to run Vikha, adds no setting anyone already running it must set), adds a migration line
that drops, renames or changes the type of something (the words of a `comment on` are no statement, and neither a
constraint put back under its name nor a column that may be empty from now on is a drop), or removes an HTTP route or an
MCP tool (a route string, with its method or without, or a `registerTool` name that the diff removes from code that may
serve it and does not add back there). `commit_message.py` asks such a change for `!` or a `BREAKING CHANGE:` footer,
and any breaking commit for its upgrade file (`adds_upgrade_file`). Standard library only, like the commit-msg hook
that imports it.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

ENV_NAME = re.compile(r"^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=")
DESTRUCTIVE = re.compile(r"\bDROP\b|\bRENAME\b|\bALTER\b.*\bTYPE\b", re.IGNORECASE)
DROPS_CONSTRAINT = re.compile(r"alter\s+table\s+([\w.]+)\s+drop\s+constraint\s+(\w+)\s*;", re.IGNORECASE)
DROP_CLAUSE = re.compile(r"drop\s+constraint\s+(\w+)\s*[,;]", re.IGNORECASE)  # one clause of a longer `alter table`
ALTERS = re.compile(r"\s*alter\s+table\s", re.IGNORECASE)
MAY_BE_EMPTY = re.compile(
    r"(?:alter\s+table\s+[\w.]+\s+)?alter\s+(?:column\s+)?\w+\s+drop\s+not\s+null\s*[,;]", re.IGNORECASE
)
COMMENT_TEXT = re.compile(r"(\bcomment\s+on\b[^;'\n]*\bis\s+)'(?:[^'\n]|'')*'", re.IGNORECASE)
DOLLAR = re.compile(r"\$(?:[A-Za-z_]\w*)?\$")  # PostgreSQL's dollar quote: `$$` or `$tag$`
DEFINES = re.compile(r"\b(?:FUNCTION|PROCEDURE)\b", re.IGNORECASE)
ROUTE = re.compile(r"""["'](?:[A-Z]+ )?(/(?:api|mcp|health|v\d+)(?:/[^"'\s]*)?)["']""")  # `'/api/x'`, `'GET /api/x'`
TOOL = re.compile(r"""(?:registerTool|\.tool)\(\s*["']([\w.-]+)["']""")
SOURCE = (".py", ".ts", ".tsx", ".mts", ".js", ".mjs")
CALLERS = frozenset({"web", "scripts", "test", "tests"})  # folders whose code asks for a route and serves none
UPGRADE_FILE = re.compile(r"deploy/upgrades/[^/]+\.json")
UPGRADE_HINT = (
    "a breaking change tells a copy what to do: add the steps a copy must take to its upgrade file "
    "deploy/upgrades/<the version it ships in>.json (.claude/rules/versioning/upgrade-files.md)"
)


@dataclass
class FileChange:
    """The lines one file gains and loses in a diff."""

    added: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    created: bool = False  # the diff makes the file (`--- /dev/null`)


def files_of(diff: str) -> dict[str, FileChange]:
    """A unified diff (`git diff`), file by file: each file's path in the new tree (the old one when deleted)."""
    files: dict[str, FileChange] = {}
    current: FileChange | None = None
    in_hunk = False
    old_path = ""
    for line in diff.splitlines():
        if line.startswith("diff --git "):
            current, in_hunk = None, False
        elif not in_hunk and line.startswith("--- "):
            old_path = line[4:].removeprefix("a/")
        elif not in_hunk and line.startswith("+++ "):
            new_path = line[4:].removeprefix("b/")
            current = files.setdefault(old_path if new_path == "/dev/null" else new_path, FileChange())
            current.created = old_path == "/dev/null"
        elif line.startswith("@@"):
            in_hunk = True
        elif current is not None and in_hunk and line.startswith("+"):
            current.added.append(line[1:])
        elif current is not None and in_hunk and line.startswith("-"):
            current.removed.append(line[1:])
    return files


def is_serving(path: str) -> bool:
    """Code that may serve routes or tools: not the page, a script or a test, which only ask for one."""
    return path.endswith(SOURCE) and CALLERS.isdisjoint(path.split("/")) and ".test." not in path


def executed(sql: str) -> str:
    """The SQL a migration runs as it applies: the dollar-quoted body of a function or procedure it creates left out.

    A body only defines what a later call may run (pg-boss's `delete_queue` drops a queue's table when Vikha deletes
    the queue), so a `DROP` there changes nothing a self-hoster has; a `DO $$ ... $$` block runs now and is kept.
    """
    kept: list[str] = []
    at = 0
    while (opening := DOLLAR.search(sql, at)) is not None:
        closing = sql.find(opening.group(0), opening.end())
        end = len(sql) if closing < 0 else closing + len(opening.group(0))
        before = sql[at : opening.start()]
        is_body = DEFINES.search(("".join(kept) + before).rsplit(";", 1)[-1]) is not None
        kept += [before, "" if is_body else sql[opening.start() : end]]
        at = end
    return "".join([*kept, sql[at:]])


def spoken(line: str) -> str:
    """A migration's line as it runs: without its line comment, and with the words of a `comment on` left out."""
    return COMMENT_TEXT.sub(r"\1''", line.split("--", maxsplit=1)[0])


def put_back(line: str, statement: str, sql: str) -> bool:
    """Whether the line only drops a constraint that the same migration adds again under its name and table.

    A check widened to allow a new value is dropped and added again in one file, by a statement of its own or as a
    clause of the `alter table` that adds it back: nothing a self-hoster has is lost and nobody acts. A line that
    drops anything more, or a constraint not added back on its table, stays breaking.
    """
    alone = DROPS_CONSTRAINT.fullmatch(line.strip())
    if alone is not None:
        table, name = (re.escape(part) for part in alone.groups())
        return re.search(rf"\balter\s+table\s+{table}\s+add\s+constraint\s+{name}\b", sql, re.IGNORECASE) is not None
    clause = DROP_CLAUSE.fullmatch(line.strip())
    if clause is None or ALTERS.match(statement) is None:
        return False
    return re.search(rf"\badd\s+constraint\s+{re.escape(clause.group(1))}\b", statement, re.IGNORECASE) is not None


def dropped_by(path: str, added: list[str]) -> list[str]:
    """The lines a migration runs as it applies that drop, rename or retype something, each named with its file.

    A line that only lets a column be empty (`drop not null`) takes nothing away: every row stays as it is.
    """
    sql = executed("\n".join(spoken(line) for line in added))
    return [
        f"{path}: `{line.strip()}`"
        for statement in sql.replace(";", ";\0").split("\0")  # each statement, with the `;` that ends it
        for line in statement.splitlines()
        if DESTRUCTIVE.search(line)
        and MAY_BE_EMPTY.fullmatch(line.strip()) is None
        and not put_back(line, statement, sql)
    ]


def breaking_reasons(diff: str) -> list[str]:
    """Why the diff is a change a self-hoster must act on; empty when it is not."""
    reasons: list[str] = []
    gone: set[str] = set()
    back: set[str] = set()
    for path, change in files_of(diff).items():
        if path.endswith(".env.example") and not change.created:  # a new example file asks no one to act
            added = {m.group(1) for line in change.added if (m := ENV_NAME.match(line))}
            removed = {m.group(1) for line in change.removed if (m := ENV_NAME.match(line))}
            reasons += [f"{path} adds the setting {name}" for name in sorted(added - removed)]
        if "/migrations/" in f"/{path}" and path.endswith(".sql"):
            reasons += dropped_by(path, change.added)
        if is_serving(path):
            for pattern in (ROUTE, TOOL):
                gone |= {m.group(1) for line in change.removed for m in pattern.finditer(line)}
                back |= {m.group(1) for line in change.added for m in pattern.finditer(line)}
    reasons += [f"the route or MCP tool `{name}` is removed" for name in sorted(gone - back)]
    return reasons


def adds_upgrade_file(diff: str) -> bool:
    """Whether the diff adds an upgrade file, or lines to one: `deploy/upgrades/<version>.json` (#217).

    A breaking commit brings the steps a copy must take; a second breaking commit for the same release adds its steps
    to the file the first one made, so lines added to one count as well as a new file.
    """
    return any(UPGRADE_FILE.fullmatch(path) and change.added for path, change in files_of(diff).items())
