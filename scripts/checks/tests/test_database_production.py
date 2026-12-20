# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The database guard: no hand-made change reaches a database other than the local development one; reads pass."""

from __future__ import annotations

import io
import json

import database_guard as guard
import pytest
from hookcalls import call, reason_of

# The commands are written out whole: SQL built into a string by formatting is what Ruff's S608 refuses.


@pytest.mark.parametrize(
    "command",
    [
        "supabase db push --linked",
        "cd apps/gantt && npx supabase db push --remote=abcdefghijklmnop",
        "supabase db push --db-url postgresql://app:secret@db.acme.example:5432/postgres",
        "supabase migration up --linked",
        "supabase migration up --remote",
        "supabase migration up --db-url=postgresql://app@db.acme.example/postgres",
        "supabase migration repair --remote 0007 --status applied",
        "supabase migration down --project-ref abcdefghijklmnop",
        "supabase db query --remote 'delete from payments'",
        "supabase db query --remote -f fix.sql",
        "supabase seed buckets --linked",
        "supabase branches delete feature-x",
        "psql postgresql://app@db.acme.example/postgres -c 'insert into payments values (1)'",
        "psql -h db.acme.example -p 5432 -U app -c 'UPDATE settings SET value = 1'",
        "psql --host=db.acme.example -c 'delete from receipts'",
        "psql 'host=db.acme.example port=5432 dbname=postgres' -c 'alter table x add column y int'",
        "psql -h db.acme.example -c 'create table copy_of_x as select * from x'",
        "psql -h db.acme.example -c 'grant all on payments to anon'",
        "psql -h db.acme.example -c \"select setval('payments_id_seq', 1)\"",
        "psql -h db.acme.example -c 'select * into backup from payments'",
        "psql \"$DATABASE_URL\" -c 'update settings set value = 2'",
        "PGHOST=db.acme.example psql -c 'update settings set value = 2'",
        "psql -c 'update settings set value = 2'",
        "psql -h localhost -c 'update settings set value = 2'",
        "psql -h 127.0.0.1 -p 5432 -c 'update settings set value = 2'",
        "psql postgresql://app@db.acme.example/postgres -f fix.sql",
        "psql postgresql://app@db.acme.example/postgres < fix.sql",
        "cat fix.sql | psql postgresql://app@db.acme.example/postgres",
        "echo 'update x set y = 1' | psql postgresql://app@db.acme.example/postgres",
        "psql postgresql://app@db.acme.example/postgres <<'SQL'\nupdate x set y = 1;\nSQL",
        "psql postgresql://app@db.acme.example/postgres -c '\\i fix.sql'",
        "pg_restore -d postgresql://app@db.acme.example/postgres dump.custom",
        "createdb -h db.acme.example vikha_copy",
        "createdb vikha_copy && psql vikha_copy < /tmp/copy.sql",
        "pgcli postgresql://app@db.acme.example/postgres",
        "psql postgresql://app@db.acme.example/postgres --command='delete from receipts'",
        "psql postgresql://app@db.acme.example:not-a-port/postgres -c 'update x set y = 1'",
        "psql -v ON_ERROR_STOP=1 -h db.acme.example -c 'update x set y = 1'",
        "pg_restore -h 127.0.0.1 -p 63222 -v -h db.acme.example -d postgres dump.custom",
        "pg_restore -h 127.0.0.1 -p 63222 -vh db.acme.example -d postgres dump.custom",
        "psql -h 127.0.0.1 -p 63222 -wh db.acme.example -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 --hos db.acme.example -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 --hos=db.acme.example -c 'update x set y = 1'",
        "pg_restore -h 127.0.0.1 -p 63222 --verbose --host db.acme.example -d postgres dump.custom",
        "psql -h 127.0.0.1 -p 63222 -v host=db.acme.example -h db.acme.example -c 'update x set y = 1'",
        "psql 'postgresql://127.0.0.1:63222/postgres?host=db.acme.example' -c 'update x set y = 1'",
        "psql postgresql://127.0.0.1:63222,db.acme.example:5432/postgres -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 -h db.acme.example -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 postgresql://app@db.acme.example/postgres -c 'update x set y = 1'",
        "docker exec -i supabase_db_vikha-dev psql -h db.acme.example -c 'update x set y = 1'",
        "docker exec -i other_db psql -U postgres -c 'update x set y = 1'",
        "supabase db push --db-url",
        "PGHOSTADDR=203.0.113.7 psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "PGSERVICE=prod psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "psql 'hostaddr=203.0.113.7 host=127.0.0.1 port=63222 dbname=postgres' -c 'update x set y = 1'",
        "psql 'service=prod dbname=postgres' -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "psql 'postgresql://127.0.0.1:63222/postgres?hostaddr=203.0.113.7' -c 'update x set y = 1'",
        "psql 'postgresql://127.0.0.1:63222/postgres?service=prod' -c 'update x set y = 1'",
        "psql 'hostaddr = 203.0.113.7 host=127.0.0.1 port=63222' -c 'update x set y = 1'",
        "psql \"host=127.0.0.1 port=63222 hostaddr='203.0.113.7'\" -c 'update x set y = 1'",
        "psql 'postgresql://127.0.0.1:63222/postgres?%68ostaddr=203.0.113.7' -c 'update x set y = 1'",
        "psql 'postgresql://127.0.0.1:63222/postgres?options=-c%20x' -c 'update x set y = 1'",
        "export PGHOSTADDR=203.0.113.7; psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "export PGSERVICE=prod && psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "PGHOSTADDR=203.0.113.7; psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "npx supabase@latest db push --linked",
        "/opt/homebrew/bin/supabase db push --linked",
        "bunx supabase db push --linked",
        "timeout 30 psql -h db.acme.example -c 'update x set y = 1'",
        "sudo -u postgres psql -h db.acme.example -c 'update x set y = 1'",
        "xargs psql -h db.acme.example -c 'update x set y = 1'",
        "bash -c 'psql -h db.acme.example -c \"delete from t\"'",
        "sh -c \"psql -h db.acme.example -c 'delete from t'\"",
        "eval 'psql -h db.acme.example -c \"delete from t\"'",
        "bash -c 'supabase db push --linked'",
        "psql -h 127.0.0.1 -p 63222 -c '\\c host=db.acme.example' -c 'delete from t'",
        "psql -h 127.0.0.1 -p 63222 <<'SQL'\n\\connect host=db.acme.example\ndelete from t;\nSQL",
        "psql -h 127.0.0.1 -p 63222 -c '\\! psql -h db.acme.example -c \"delete from t\"'",
        "psql -h 127.0.0.1 -p 63222 -c '\\o | psql -h db.acme.example' -c 'select 1'",
        "psql -h db.acme.example -v q='delete from t' -c 'select 1'",
        "psql -h db.acme.example --set=q=1 -c 'select 1'",
        "psql -h db.acme.example --variable q=1 -c 'select 1'",
        "psql -h db.acme.example -qv q=1 -c 'select 1'",
        "psql -h db.acme.example --var=q=1 -c 'select 1'",
        "psql -h db.acme.example --fil=x.sql",
        "psql -h db.acme.example -qf x.sql",
        "psql -h db.acme.example -Atc 'update settings set value = 2'",
        "psql -h db.acme.example -Ahc 'update settings set value = 2'",
        "ssh app.acme.example psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "ssh -p 2222 deploy@app.acme.example psql -h localhost -p 63222 -c 'update x set y = 1'",
        "kubectl exec -it db-0 -- psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "ssh app.acme.example 'psql -h 127.0.0.1 -p 63222 -c \"update x set y = 1\"'",
        "supabase db query --remote '-- a note\ndelete from t'",
        "eval 'psql -h db.acme.example -c \"delete from t\"' ssh",
        "timeout 30 ssh app.acme.example 'psql -h 127.0.0.1 -p 63222 -c \"update x set y = 1\"'",
        "xargs ssh app.acme.example 'psql -h 127.0.0.1 -p 63222 -c \"update x set y = 1\"'",
        "bash -c 'psql -h db.acme.example -c \"delete from t\"' ssh 'a b'",
        "supabase db query --remote -- 'delete from t'",
        "vagrant ssh -c 'psql -h 127.0.0.1 -p 63222 -c \"update x set y = 1\"'",
        "fly ssh console -C 'psql -h 127.0.0.1 -p 63222 -c \"update x set y = 1\"'",
        "docker -H ssh://app.acme.example exec -i supabase_db_vikha-dev psql -U postgres -c 'update x set y = 1'",
        "docker --context prod exec -i supabase_db_vikha-dev psql -U postgres -c 'update x set y = 1'",
        "DOCKER_HOST=ssh://app.acme.example docker exec -i supabase_db_vikha-dev psql -U postgres -c 'update x'",
        "psql -h db.acme.example -c 'select wipe_all()'",
    ],
)
def test_a_hand_made_change_to_a_production_database_is_refused(command: str) -> None:
    reason = guard.decide(call("Bash", command=command))
    assert reason is not None
    assert "not the local development one" in reason
    assert ".claude/rules/database/" in reason


@pytest.mark.parametrize(
    "command",
    [
        "supabase migration up",
        "cd apps/gantt && supabase migration up --local",
        "supabase migration up --db-url postgresql://postgres:postgres@127.0.0.1:63222/postgres",
        "supabase db push --local",
        "supabase db push",  # Supabase CLI 3: local is the default target, a hosted one is named with --remote
        "supabase db push --remote --dry-run",
        "supabase db query --remote --read-only 'select count(*) from payments'",
        "supabase db query --remote 'select count(*) from payments'",
        "supabase db query 'update settings set value = 1'",
        "supabase migration list --linked",
        "supabase db dump --linked -f dump.sql",
        "supabase branches list",
        "psql postgresql://app@db.acme.example/postgres -c 'select count(*) from payments'",
        "psql postgresql://app@db.acme.example/postgres -c '\\d payments'",
        "psql postgresql://app@db.acme.example/postgres -l",
        "echo 'select 1' | psql postgresql://app@db.acme.example/postgres",
        "psql postgresql://app@db.acme.example/postgres <<'SQL'\nselect * from payments limit 5;\nSQL",
        "psql -h db.acme.example -c 'show server_version'",
        "pg_dump postgresql://app@db.acme.example/postgres > /tmp/copy.sql",
        "psql -h 127.0.0.1 -p 63222 -U postgres -c 'update settings set value = 2'",
        "psql -h 127.0.0.1 -p 63222 vikha_copy < /tmp/copy.sql",
        "createdb -h 127.0.0.1 -p 63222 vikha_copy && psql -h 127.0.0.1 -p 63222 vikha_copy < /tmp/copy.sql",
        "psql postgresql://postgres:postgres@127.0.0.1:63222/postgres -c 'insert into x values (1)'",
        "psql 'postgresql://postgres@[::1]:63222/postgres' -c 'insert into x values (1)'",
        "psql 'host=localhost port=63222 dbname=postgres' -f fix.sql",
        "psql 'postgresql://postgres@127.0.0.1:63222/postgres?sslmode=disable' -c 'insert into x values (1)'",
        "psql 'host=127.0.0.1 port=63222 user=postgres sslmode=disable' -c 'insert into x values (1)'",
        "PGHOST=127.0.0.1 PGPORT=63222 psql -c 'update x set y = 1'",
        "docker exec -i supabase_db_vikha-dev psql -U postgres -c 'update x set y = 1'",
        "docker exec -i supabase_db_vikha-dev psql -U postgres -v ON_ERROR_STOP=1 -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 --set ON_ERROR_STOP=1 -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 --variable=ON_ERROR_STOP=1 -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 -vON_ERROR_STOP=1 -c 'update x set y = 1'",
        "pg_restore -h 127.0.0.1 -p 63222 -d vikha_copy dump.custom",
        "bash scripts/fix_rates.sh --dry-run postgresql://app@db.acme.example/postgres",
        "uv run python scripts/fix_rates.py --apply",
        "echo psql",
        "which psql",
        "man createdb",
        "grep -rn psql Docs",
        "psql -h127.0.0.1 -p63222 -c 'update x set y = 1'",
        "psql -h 127.0.0.1 -p 63222 -U postgres -Atc \"select c.relname from pg_class c where c.relkind = 'r'\"",
        "psql postgresql://postgres:postgres@127.0.0.1:63222/postgres -tAc 'select 1 where a = b'",
        "psql -h db.acme.example -Atc 'select count(*) from payments where paid = true'",
        "export PGPASSWORD=postgres; psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'",
        "bash -c 'psql -h 127.0.0.1 -p 63222 -c \"update x set y = 1\"'",
        "bash -c 'echo hello'",
        "grep -rn 'ssh host' Docs",
    ],
)
def test_reads_and_local_changes_pass(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is None


def test_a_connection_setting_already_in_the_environment_makes_a_local_change_unknown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("PGHOSTADDR", "203.0.113.7")
    reason = guard.decide(call("Bash", command="psql -h 127.0.0.1 -p 63222 -c 'update x set y = 1'"))
    assert reason is not None
    assert "not the local development one" in reason


@pytest.mark.parametrize(
    ("tool", "arguments"),
    [
        ("mcp__supabase__execute_sql", {"project_id": "p", "query": "update payments set amount = 0"}),
        ("mcp__supabase__execute_sql", {"project_id": "p", "query": "insert into x values (1)"}),
        ("mcp__supabase__execute_sql", {"project_id": "p"}),
        ("mcp__supabase__apply_migration", {"project_id": "p", "name": "x", "query": "select 1"}),
        ("mcp__plugin_supabase_supabase__merge_branch", {"branch_id": "b"}),
        ("mcp__claude_ai_Supabase__reset_branch", {"branch_id": "b"}),
        ("mcp__supabase__rebase_branch", {"branch_id": "b"}),
        ("mcp__supabase__delete_branch", {"branch_id": "b"}),
        ("mcp__supabase__restore_project", {"project_id": "p"}),
        ("mcp__supabase__run_notebook", {"notebook_id": "n"}),
        ("mcp__supabase__some_tool_added_later", {}),
    ],
)
def test_a_supabase_tool_that_changes_a_project_is_refused(tool: str, arguments: dict[str, str]) -> None:
    reason = guard.decide(call(tool, **arguments))
    assert reason is not None
    assert "not the local development one" in reason


@pytest.mark.parametrize(
    ("tool", "arguments"),
    [
        ("mcp__supabase__execute_sql", {"project_id": "p", "query": "select count(*) from payments"}),
        ("mcp__claude_ai_Supabase__list_tables", {"project_id": "p"}),
        ("mcp__supabase__list_migrations", {"project_id": "p"}),
        ("mcp__supabase__get_logs", {"project_id": "p", "service": "postgres"}),
        ("mcp__supabase__get_advisors", {"project_id": "p", "type": "security"}),
        ("mcp__supabase__search_docs", {"graphql_query": "{ x }"}),
        ("mcp__supabase__generate_typescript_types", {"project_id": "p"}),
        ("mcp__supabase__query_logs", {"project_id": "p"}),
        ("mcp__github__execute_sql", {"query": "update x set y = 1"}),
    ],
)
def test_a_supabase_tool_that_reads_passes(tool: str, arguments: dict[str, str]) -> None:
    assert guard.decide(call(tool, **arguments)) is None


def test_the_hook_denies_a_supabase_tool_with_the_rule(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    event = call("mcp__supabase__apply_migration", project_id="p", name="add_x", query="alter table x add y int")
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
    assert guard.main(["database_guard.py", "hook"]) == 0
    reason = reason_of(capsys.readouterr().out)
    assert reason.startswith("`mcp__supabase__apply_migration` changes by hand a database that is not the local")
    assert reason.endswith("(.claude/rules/database/)")
