# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A migration is breaking by what it runs as it applies, not by what a function it creates may run later or what a
comment says; a route is gone only when the diff does not write it again, with its method or without."""

from __future__ import annotations

import breaking
import pytest

FUNCTION_BODY = [
    "CREATE FUNCTION public.delete_queue(queue_name text)",
    "RETURNS VOID AS",
    "$$",
    "BEGIN",
    "  EXECUTE format('DROP TABLE IF EXISTS public.%I', queue_name);",
    "  EXECUTE format($cmd$ALTER TABLE x ALTER COLUMN c TYPE int$cmd$);",
    "END;",
    "$$",
    "LANGUAGE plpgsql;",
]


def migration(*added: str) -> str:
    """A diff that adds these lines to a migration."""
    lines = "".join(f"+{line}\n" for line in added)
    return f"diff --git a/db/migrations/0007_x.sql b/db/migrations/0007_x.sql\n--- a/x\n+++ b/db/migrations/0007_x.sql\n@@ -0,0 +1 @@\n{lines}"


@pytest.mark.parametrize(
    ("added", "expected"),
    [
        (FUNCTION_BODY, []),
        (["CREATE PROCEDURE p() AS $$ DROP TABLE t $$ LANGUAGE sql;"], []),
        (["DO $$ BEGIN", "  DROP TABLE t;", "END $$;"], ["db/migrations/0007_x.sql: `DROP TABLE t;`"]),
        ([*FUNCTION_BODY, "DROP TABLE t;"], ["db/migrations/0007_x.sql: `DROP TABLE t;`"]),
    ],
)
def test_a_drop_counts_only_where_the_migration_runs_it(added: list[str], expected: list[str]) -> None:
    assert breaking.breaking_reasons(migration(*added)) == expected


@pytest.mark.parametrize(
    ("added", "expected"),
    [
        (
            [
                "alter table log drop constraint log_action_check;",
                "alter table log add constraint log_action_check",
                "  check (a in ('x', 'y'));",
            ],
            [],
        ),
        (
            [
                "ALTER TABLE log DROP CONSTRAINT log_action_check;",
                "ALTER TABLE log ADD CONSTRAINT log_action_check CHECK (a <> '');",
            ],
            [],
        ),
        (
            ["alter table log drop constraint log_action_check;"],
            ["db/migrations/0007_x.sql: `alter table log drop constraint log_action_check;`"],
        ),
        (
            [
                "alter table log drop constraint log_action_check;",
                "alter table other add constraint log_action_check check (a <> '');",
            ],
            ["db/migrations/0007_x.sql: `alter table log drop constraint log_action_check;`"],
        ),
        (
            ["alter table log drop constraint log_a;", "alter table log add constraint log_b check (a <> '');"],
            ["db/migrations/0007_x.sql: `alter table log drop constraint log_a;`"],
        ),
        (
            [
                "alter table log drop constraint log_a, drop column c;",
                "alter table log add constraint log_a check (a <> '');",
            ],
            ["db/migrations/0007_x.sql: `alter table log drop constraint log_a, drop column c;`"],
        ),
    ],
)
def test_a_constraint_put_back_under_its_name_in_the_same_migration_is_no_break(
    added: list[str], expected: list[str]
) -> None:
    assert breaking.breaking_reasons(migration(*added)) == expected


ONE_ALTER = ["alter table log", "    add column source text,", "    drop constraint log_a,"]
DROPPED = ["db/migrations/0007_x.sql: `drop constraint log_a,`"]


@pytest.mark.parametrize(
    ("added", "expected"),
    [
        ([*ONE_ALTER, "    add constraint log_a check (", "        a <> ''", "    );"], []),
        ([*ONE_ALTER, "    add constraint log_b check (a <> '');"], DROPPED),
        (
            ["alter table other", "    drop constraint log_a;", *ONE_ALTER, "    add constraint log_a check (true);"],
            ["db/migrations/0007_x.sql: `drop constraint log_a;`"],
        ),
        (
            ["create table log (a text);", "    drop constraint log_a,", "    add constraint log_a check (true);"],
            DROPPED,
        ),
    ],
)
def test_a_constraint_put_back_by_the_alter_that_drops_it_is_no_break(added: list[str], expected: list[str]) -> None:
    assert breaking.breaking_reasons(migration(*added)) == expected


def test_a_column_that_may_be_empty_from_now_on_is_no_break() -> None:
    clause = ("alter table log", "    alter column was drop not null,", "    add column source text;")
    alone = ("ALTER TABLE log ALTER COLUMN was DROP NOT NULL;", "alter table public.log alter was drop not null;")
    assert breaking.breaking_reasons(migration(*clause, *alone)) == []


def test_what_a_migration_drops_beside_a_column_that_may_be_empty_is_still_a_break() -> None:
    found = breaking.breaking_reasons(
        migration(
            "alter table log",
            "alter column was drop not null, drop column source,",
            "alter column was drop not null,",
            "drop column other,",
            "alter column was drop default;",
        )
    )
    assert found == [
        "db/migrations/0007_x.sql: `alter column was drop not null, drop column source,`",
        "db/migrations/0007_x.sql: `drop column other,`",
        "db/migrations/0007_x.sql: `alter column was drop default;`",
    ]


COMMENT = "comment on column log.sources is 'Each source''s own id, which stays through a rename.';"
RUN_NOW = "do $$ begin execute 'drop table t'; end $$;"


@pytest.mark.parametrize(
    ("added", "expected"),
    [
        ([COMMENT], []),
        (["COMMENT ON TABLE log IS 'Rows we never drop';"], []),
        ([f"{COMMENT} drop table t;"], ["db/migrations/0007_x.sql: `drop table t;`"]),
        (
            ["comment on table log is 'kept -- for now';", "drop table t;", "comment on table u is 'x';"],
            ["db/migrations/0007_x.sql: `drop table t;`"],
        ),
        ([RUN_NOW], ["db/migrations/0007_x.sql: `do $$ begin execute 'drop table t';`"]),
    ],
)
def test_the_words_of_a_comment_are_no_statement(added: list[str], expected: list[str]) -> None:
    assert breaking.breaking_reasons(migration(*added)) == expected


def source(removed: list[str], added: list[str], path: str = "apps/gantt/server/src/a.ts") -> str:
    """A diff that takes these lines out of a file, one the server runs unless said, and puts these in."""
    lines = "".join(f"-{line}\n" for line in removed) + "".join(f"+{line}\n" for line in added)
    return f"diff --git a/{path} b/{path}\n--- a/{path}\n+++ b/{path}\n@@ -1 +1 @@\n{lines}"


@pytest.mark.parametrize("path", ["apps/gantt/web/src/httpMatch.ts", "scripts/checks/copy_state.py"])
def test_a_caller_that_stops_asking_a_route_takes_no_route_away(path: str) -> None:
    assert breaking.breaking_reasons(source(["await fetchFn('/api/match')"], [], path)) == []


@pytest.mark.parametrize("path", ["apps/gantt/web/src/httpMatch.ts", "scripts/checks/copy_state.py"])
def test_a_route_the_server_loses_is_gone_though_a_caller_starts_asking_it(path: str) -> None:
    asked = source([], ["await fetchFn('/api/match')"], path)
    assert breaking.breaking_reasons(source(["app.get('/api/match', h)"], []) + asked) == [
        "the route or MCP tool `/api/match` is removed"
    ]


@pytest.mark.parametrize(
    ("removed", "added", "expected"),
    [
        (["if (path === '/api/plan' && method === 'GET')"], ["const OPEN = ['GET /api/plan', 'POST /api/read'];"], []),
        (["const OPEN = ['GET /api/plan'];"], ["app.get('/api/plan', h)"], []),
        (["const OPEN = ['GET /api/plan'];"], ["const OPEN = [];"], ["the route or MCP tool `/api/plan` is removed"]),
        (["const OPEN = ['get /api/plan'];"], ["const OPEN = [];"], []),
    ],
)
def test_a_route_is_read_with_its_method_or_without(removed: list[str], added: list[str], expected: list[str]) -> None:
    assert breaking.breaking_reasons(source(removed, added)) == expected
