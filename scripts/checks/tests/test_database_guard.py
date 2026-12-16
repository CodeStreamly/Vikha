# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The database guard: no command destroys a database, local or production; reading one passes.

A hand-made change to a production database: `test_database_production.py`.
"""

from __future__ import annotations

import io
import json

import database_guard as guard
import pytest
from hookcalls import call, reason_of
from parsing import Json


@pytest.mark.parametrize(
    "command",
    [
        "supabase db reset",
        "cd apps/gantt && npx supabase db reset --local",
        "supabase stop --no-backup",
        "docker volume rm supabase_db_gantt",
        "docker volume prune -f",
        "cd apps/gantt; docker compose down -v",
        "docker compose -f compose.yaml down --volumes",
        "docker system prune --volumes",
        "dropdb -h 127.0.0.1 vikha",
        "psql \"$DATABASE_URL\" -c 'DROP TABLE payments'",
        'psql -c "truncate settings"',
        "echo 'drop schema public cascade' | psql postgres://localhost/vikha",
        "psql vikha <<'SQL'\nDROP DATABASE vikha;\nSQL",
    ],
)
def test_destroying_a_database_is_refused(command: str) -> None:
    reason = guard.decide(call("Bash", command=command))
    assert reason is not None
    assert "destroys a database" in reason


@pytest.mark.parametrize(
    "command",
    [
        "psql -c 'select 1'",
        "supabase status",
        "supabase stop",
        "supabase start --workdir apps/gantt",
        "docker compose down",
        "docker volume ls",
        "pg_dump vikha > /tmp/copy.sql",
        "createdb -h 127.0.0.1 -p 63222 vikha_copy && psql -h 127.0.0.1 -p 63222 vikha_copy < /tmp/copy.sql",
        "echo 'drop table' > notes.txt",
    ],
)
def test_reading_or_copying_passes(command: str) -> None:
    others: list[dict[str, Json]] = [
        call("Write", file_path="a.sql", content="DROP TABLE x;"),
        {"tool_name": "Bash", "tool_input": "not a dict"},
    ]
    assert [guard.decide(event) for event in [call("Bash", command=command), *others]] == [None, None, None]


def test_the_hook_denies_with_the_reason(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(call("Bash", command="supabase db reset"))))
    assert guard.main(["database_guard.py", "hook"]) == 0
    assert "destroys a database" in reason_of(capsys.readouterr().out)
