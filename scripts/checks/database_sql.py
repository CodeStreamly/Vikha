# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a piece of SQL does to a database: it reads, or it may change something, and a doubt counts as a change.

SQL changes a database when it holds a word that writes, changes the schema or the rights (`insert`, `update`,
`delete`, `merge`, `alter`, `create`, `drop`, `truncate`, `grant`, `revoke`, `comment on`, `copy`, `select ...
into`, `vacuum`, `call`, `do`...), calls a function that changes state (`setval`, `nextval`, `set_config`,
`pg_terminate_backend`, `dblink_exec`, the large-object and the `pg_create_*` / `pg_drop_*` functions), calls any
function outside the few known to read (`READ_CALLS`: `count`, `now`, `lower`...), since what a function the project
defines does (`select wipe_all()`) cannot be read from the call, or a psql
meta-command other than a few that only read (`\\d...`, `\\l`, `\\conninfo`, `\\x`, `\\timing`, `\\echo`, `\\q`,
`\\?`, `\\h`, `\\encoding`): any other one may run, send or write what the guard cannot read (`\\i`, `\\gexec`,
`\\g |cmd`, `\\o`, `\\!`, `\\copy`, `\\lo_*`, `\\setenv`), or set a psql variable, as `:name` can, which can
assemble a write from parts. The words are matched anywhere, also inside a quoted string, so a read that only
names `update` in a literal is refused too: the guard fails closed. Everything else is a read: `select`, `show`,
`explain`, `\\d`, `\\dt`. A comment (`/* */`, `--`) counts as a change: it can split a word or a call apart.

Its limit: a function reached with no parentheses (an operator or a cast the project defines) reads as a read. What
covers it is outside the text, as `database_production.py` says.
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
CALL = re.compile(r'((?:"[^"]*"|\w+)(?:\s*\.\s*(?:"[^"]*"|\w+))?)\s*\(')  # a name, maybe in a schema, then `(`
READ_CALLS = frozenset(  # words before `(` that read: SQL's own words, types, and functions that change nothing
    {"select", "from", "where", "and", "or", "not", "in", "exists", "any", "all", "some", "values", "on", "as"}
    | {"join", "using", "over", "filter", "within", "by", "having", "when", "then", "else", "case", "with", "union"}
    | {"cast", "numeric", "decimal", "varchar", "char", "timestamp", "timestamptz", "interval", "time", "date"}
    | {"count", "sum", "avg", "min", "max", "coalesce", "nullif", "greatest", "least", "now", "version"}
    | {"lower", "upper", "length", "trim", "substring", "concat", "round", "abs", "floor", "ceil", "extract"}
    | {"date_trunc", "to_char", "to_date", "age", "string_agg", "array_agg", "json_agg", "jsonb_agg", "row_number"}
    | {"current_database", "current_schema", "current_setting", "pg_size_pretty", "pg_database_size"}
    | {"pg_relation_size", "pg_total_relation_size", "pg_table_size", "pg_indexes_size"}
)
META = re.compile(r"\\([A-Za-z?!]\w*\+?)")  # a psql meta-command: a backslash, then its name
READ_META = re.compile(r"d\w*\+?|l\+?|conninfo|x|timing|echo|q|\?|h|help|encoding")  # the only ones that pass
VARIABLE = re.compile(r":(?:[A-Za-z_]\w*|'\w+'|\"\w+\")")  # psql interpolation, looked for once casts are out
COMMENT = re.compile(r"/\*|--")  # a comment may split a word or a call (`wipe_all/**/()`): the guard cannot read it
CAST = re.compile(r"::")  # psql reads `::` as a cast and the colon after it as a variable's


def changes(sql: str) -> bool:
    """Does this SQL (or psql input) change a database, or run something the guard cannot read?"""
    unseen = "`" in sql or any(not READ_META.fullmatch(name) for name in firsts(META, sql))  # `...` runs a shell
    return (
        unseen
        or bool(COMMENT.search(sql))
        or bool(VARIABLE.search(CAST.sub(" ", sql)))
        or any(pattern.search(sql) for pattern in (WRITE_WORDS, WRITE_CALLS))
        or any(name.lower() not in READ_CALLS for name in firsts(CALL, sql))
    )
