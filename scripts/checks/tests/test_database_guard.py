# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The database guard: the local development database may be wiped and rebuilt; no other database is destroyed.

A hand-made change to a production database: `test_database_production.py`.
"""

from __future__ import annotations

import io
import json

import database_guard as guard
import pytest
from hookcalls import call, reason_of
from parsing import Json
from repo import ROOT


@pytest.mark.parametrize(
    "command",
    [
        "supabase db reset --linked",
        "supabase db reset",
        "supabase --workdir apps/gantt db reset --linked",
        "supabase --debug db reset",
        "supabase db --debug reset --linked",
        "supabase db --workdir apps/gantt reset --linked",
        "npx supabase@2 db reset --linked",
        "/usr/local/bin/supabase db reset --linked",
        "/usr/bin/docker volume rm vikha_pgdata",
        "/opt/homebrew/bin/dropdb -h db.acme.example vikha",
        "supabase db reset --workdir /Users/dana/Other/apps/gantt",
        "cd apps && supabase db reset --workdir apps/gantt",
        "builtin cd /tmp && supabase db reset --workdir apps/gantt",
        "true; supabase stop --no-backup --workdir apps/gantt",
        "supabase db reset --workdir apps/x/../gantt",
        f"supabase db reset --workdir {ROOT}/apps/../apps/gantt",
        f"cd /tmp && supabase db reset --workdir {ROOT}/apps/gantt",
        f"ln -sfn /tmp/x {ROOT}/apps/gantt && supabase db reset --workdir {ROOT}/apps/gantt",
        "builtin cd /tmp && bash -c 'supabase db reset --workdir apps/gantt'",
        "builtin cd /tmp && eval 'supabase db reset --workdir apps/gantt'",
        "supabase db reset --workdir apps/gantt --debug=$(ln -sfn /tmp/x apps/gantt)",
        "supabase db reset --workdir apps/gantt --debug=`ln -sfn /tmp/x apps/gantt`",
        "supabase db reset --workdir apps/gantt < <(ln -sfn /tmp/x apps/gantt)",
        "supabase db reset --workdir apps/gantt --debug =(ln -sfn /tmp/x apps/gantt)",
        "supabase db reset --workdir apps/gantt --debug=${X@P}",
        "supabase db reset --workdir apps/gantt *(e:'ln -sfn /tmp/x apps/gantt':)",
        "DOCKER_HOST=tcp://db.acme.example:2375 supabase db reset --workdir apps/gantt",
        "DOCKER_CONTEXT=staging supabase stop --no-backup --workdir apps/gantt",
        "supabase db reset --workdir apps/gantt --debug=$X",
        "SUPABASE_PROJECT_ID=other supabase stop --no-backup --workdir apps/gantt",
        "export SUPABASE_WORKDIR=../other; supabase db reset --workdir apps/gantt",
        "cd apps/gantt && npx supabase db reset --local",
        "supabase db reset --workdir ../other/apps/api",
        "supabase db reset --workdir apps/gantt --project-id other",
        "supabase stop --no-backup",
        "supabase stop --no-backup --all --workdir apps/gantt",
        "supabase stop --no-backup --db-url postgresql://postgres@127.0.0.1:63222/postgres",
        "supabase stop --no-backup --all=true --workdir apps/gantt",
        "supabase stop --no-backup=true",
        "supabase db reset --workdir apps/gantt --workdir ../other/apps/api",
        "supabase db reset --workdir=apps/gantt --project-id vikha-dev --project-id other",
        "supabase db reset --db-url postgresql://postgres@127.0.0.1:63222/postgres --db-url postgresql://app@db.acme.example/x",
        "dropdb -h 127.0.0.1 -p 63222 --maintenance-db=postgresql://app@db.acme.example/postgres vikha",
        "dropdb -h 127.0.0.1 -p 63222 --maintenance-db postgresql://app@db.acme.example/postgres vikha",
        "cd apps/gantt && npx supabase db reset --remote",
        "supabase db reset --db-url postgresql://app@db.acme.example/postgres",
        "docker volume rm vikha_pgdata",
        "docker volume rm supabase_db_vikha-dev vikha_pgdata",
        "docker volume prune -f",
        "cd apps/gantt; docker compose down -v",
        "docker compose -f compose.yaml down --volumes",
        "docker system prune --volumes",
        "dropdb -h db.acme.example vikha",
        "dropdb vikha",
        "psql \"$DATABASE_URL\" -c 'DROP TABLE payments'",
        'psql -c "truncate settings"',
        "echo 'drop schema public cascade' | psql postgres://localhost/vikha",
        "psql vikha <<'SQL'\nDROP DATABASE vikha;\nSQL",
        "PGSERVICE=prod psql -h 127.0.0.1 -p 63222 -c 'drop table payments'",
    ],
)
def test_destroying_a_database_is_refused(command: str) -> None:
    reason = guard.decide(call("Bash", command=command))
    assert reason is not None
    assert "destroys a database" in reason


@pytest.mark.parametrize(
    "command",
    [
        "supabase db reset --workdir apps/gantt",
        "npx supabase db reset --local --workdir=apps/gantt --no-seed",
        f"supabase db reset --workdir {ROOT}/apps/gantt --project-id vikha-dev",
        "supabase --workdir apps/gantt db reset",
        "supabase db reset --workdir apps/gantt && bash scripts/seed.sh",
        "bash -c 'supabase db reset --workdir apps/gantt'",
        "SUPABASE_TELEMETRY_DISABLED=1 supabase db reset --workdir apps/gantt",
        "psql -h 127.0.0.1 -p 63222 -Upostgres -c 'drop table payments'",
        "supabase db reset --db-url postgresql://postgres:postgres@127.0.0.1:63222/postgres",
        "supabase stop --no-backup --workdir apps/gantt",
        "supabase stop --no-backup --all=false --workdir apps/gantt",
        "docker volume rm supabase_db_vikha-dev",
        "docker volume rm supabase_db_vikha-dev supabase_config_vikha-dev",
        "dropdb -h 127.0.0.1 -p 63222 vikha_copy",
        "psql -h 127.0.0.1 -p 63222 -U postgres -c 'drop table payments'",
        "docker exec -i supabase_db_vikha-dev psql -U postgres -c 'truncate settings'",
        "psql postgresql://postgres@127.0.0.1:63222/postgres <<'SQL'\ndrop schema public cascade;\nSQL",
    ],
)
def test_the_local_development_database_may_be_wiped(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is None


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


@pytest.mark.parametrize("name", ["SUPABASE_PROJECT_ID", "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG"])
def test_a_setting_already_in_the_environment_that_may_move_the_stack_makes_a_reset_unknown(
    monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    monkeypatch.setenv(name, "other")
    reason = guard.decide(call("Bash", command="supabase db reset --workdir apps/gantt"))
    assert reason is not None
    assert "destroys a database" in reason


def test_a_relative_folder_is_read_from_where_the_session_stands() -> None:
    event = call("Bash", command="supabase db reset --workdir apps/gantt")
    assert [guard.decide({**event, "cwd": str(ROOT / "apps")}) is None, guard.decide({**event, "cwd": str(ROOT)})] == [
        False,
        None,
    ]


def test_the_hook_denies_with_the_reason(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(call("Bash", command="supabase db reset --linked"))))
    assert guard.main(["database_guard.py", "hook"]) == 0
    assert "destroys a database" in reason_of(capsys.readouterr().out)
