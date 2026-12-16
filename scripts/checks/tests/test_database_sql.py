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
    ],
)
def test_a_write_hidden_in_psql_variables_or_output_counts_as_a_change(sql: str) -> None:
    assert changes(sql) is True


@pytest.mark.parametrize(
    "sql",
    [
        "select id::text from t",
        "select '10:30'::time",
        "show server_version",
        "\\dt",
        "explain select 1",
    ],
)
def test_a_read_with_casts_and_times_is_still_a_read(sql: str) -> None:
    assert changes(sql) is False
