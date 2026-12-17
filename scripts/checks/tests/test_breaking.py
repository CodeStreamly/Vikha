# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A migration is breaking by what it runs as it applies, not by what a function it creates may run later."""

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
