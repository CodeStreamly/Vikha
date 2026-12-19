# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a piece of SQL does to a database: it reads, or it may change something, and a doubt counts as a change.

SQL changes a database when it holds a word that writes, changes the schema or the rights (`insert`, `update`,
`delete`, `merge`, `alter`, `create`, `drop`, `truncate`, `grant`, `revoke`, `comment on`, `copy`, `select ...
into`, `vacuum`, `call`, `do`...), calls a function that changes state (`setval`, `nextval`, `set_config`,
`pg_terminate_backend`, `dblink_exec`, the large-object and the `pg_create_*` / `pg_drop_*` functions), or a psql
meta-command other than a few that only read (`\\d...`, `\\l`, `\\conninfo`, `\\x`, `\\timing`, `\\echo`, `\\q`,
`\\?`, `\\h`, `\\encoding`): any other one may run, send or write what the guard cannot read (`\\i`, `\\gexec`,
`\\g |cmd`, `\\o`, `\\!`, `\\copy`, `\\lo_*`, `\\setenv`), or set a psql variable, as `:name` can, which can
assemble a write from parts. The words are matched anywhere, also inside a quoted string, so a read that only
names `update` in a literal is refused too: the guard fails closed. Everything else is a read: `select`, `show`,
`explain`, `\\d`, `\\dt`.

@knownIssue guard - a function the project defines itself (`select wipe_all()`), or SQL built at run time and handed to
an unlisted function, reads as a read: the guard cannot know what a function body does. Hand-made SQL against
production stays a rule (`.claude/rules/database/`); the guard catches the plain writes. A client run on another
machine (`ssh host psql ...`) is not looked into either (#313).
"""

from __future__ import annotations

import re

from parsing import firsts

WRITE_WORDS = re.compile(
    r"\b(?:insert|update|delete|merge|upsert|alter|create|drop|truncate|grant|revoke|comment\s+on|copy|into|vacuum"
    r"|reindex|cluster|refresh|lock|call|do|import|reassign|security\s+label|discard|notify|set\s+(?:role|session))\b",
    re.IGNORECASE,
)
WRITE_CALLS = re.compile(
    r"\b(?:setval|nextval|set_config|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile"
    r"|dblink_exec|lo_\w+|pg_(?:create|drop)_\w+)\s*\(",
    re.IGNORECASE,
)
META = re.compile(r"\\([A-Za-z?!]\w*\+?)")  # a psql meta-command: a backslash, then its name
READ_META = re.compile(r"d\w*\+?|l\+?|conninfo|x|timing|echo|q|\?|h|help|encoding")  # the only ones that pass
VARIABLE = re.compile(r":(?:[A-Za-z_]\w*|'\w+'|\"\w+\")")  # psql interpolation, looked for once casts are out
CAST = re.compile(r"::")  # psql reads `::` as a cast and the colon after it as a variable's


def changes(sql: str) -> bool:
    """Does this SQL (or psql input) change a database, or run something the guard cannot read?"""
    unseen = "`" in sql or any(not READ_META.fullmatch(name) for name in firsts(META, sql))  # `...` runs a shell
    return (
        unseen
        or bool(VARIABLE.search(CAST.sub(" ", sql)))
        or any(pattern.search(sql) for pattern in (WRITE_WORDS, WRITE_CALLS))
    )
