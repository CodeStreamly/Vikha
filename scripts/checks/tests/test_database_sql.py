# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""SQL that may change a database: psql variables can assemble a write the words alone never show."""

from __future__ import annotations

import pytest
from database_sql import changes


@pytest.mark.parametrize(
    "sql",
    [
        "\\set a 'del'\n\\set b 'ete from t'\n:a:b;",
        "select 'del' || 'ete from t' as q \\gset\n:q;",
        "select :'q';",
        'select :"q";',
        "\\o /tmp/out.sql",
        "\\w /tmp/out.sql",
        "\\e",
        "\\ef wipe_all",
        "select 1 \\g |sh",
        "select 1 \\gx /tmp/f",
        "\\lo_unlink 1",
        "\\setenv PGHOST db.acme.example",
        "\\cd /tmp",
        "\\s /tmp/history",
        "select x:::q",
        "\\getenv q PGQ",
        "\\prompt q",
        "\\echo `psql -h db.acme.example -c 'drop table t'`",
    ],
)
def test_a_write_hidden_in_psql_variables_or_output_counts_as_a_change(sql: str) -> None:
    assert changes(sql) is True


@pytest.mark.parametrize(
    "sql",
    [
        "select wipe_all()",
        "select public.wipe_all()",
        "SELECT Reset_Payments (1)",
        "select run_sql(format('%s', 'x'))",
        'select "wipe"()',
        "select wipe_all/**/()",
        "select wipe_all -- a note\n()",
        "select count(*) from t /* a note */",
    ],
)
def test_a_call_to_a_function_the_guard_cannot_see_into_counts_as_a_change(sql: str) -> None:
    assert changes(sql) is True


@pytest.mark.parametrize(
    "sql",
    [
        "select count(*) from payments where paid = true",
        "select coalesce(max(amount), 0), now() from payments",
        "select id from t where id in (1, 2) and exists (select 1 from u)",
        "select pg_size_pretty(pg_database_size(current_database()))",
        "select lower(name), date_trunc('day', at) from t",
        "select cast(x as numeric(10, 2)) from t",
    ],
)
def test_a_read_that_calls_only_functions_that_read_is_still_a_read(sql: str) -> None:
    assert changes(sql) is False


@pytest.mark.parametrize(
    "sql",
    [
        "select id::text from t",
        "select '10:30'::time",
        "show server_version",
        "\\dt",
        "explain select 1",
        "\\d+ t",
        "\\l+",
        "\\conninfo",
        "\\x\nselect 1;",
        "\\timing\nselect 1;",
        "\\echo hi",
        "\\q",
    ],
)
def test_a_read_with_casts_and_times_is_still_a_read(sql: str) -> None:
    assert changes(sql) is False
