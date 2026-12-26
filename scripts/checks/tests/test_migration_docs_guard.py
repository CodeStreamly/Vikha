# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The migration guard: a migration or its rollback is written only after this agent asked Context7 how, lately."""

from __future__ import annotations

import io
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import migration_docs_guard as guard
import pytest
from hookcalls import SESSION, call, edit, reason_of, write
from parsing import Json
from repo import ROOT

NOW = datetime(2026, 12, 17, 18, 0, tzinfo=UTC)
MIGRATION = str(ROOT / "apps/gantt/supabase/migrations/20261217180000_add_notes.sql")
ROLLBACK = str(ROOT / "apps/gantt/supabase/rollbacks/20261217180000_add_notes.sql")
SUPABASE = "/supabase/supabase"
QUESTION = "how to write a migration and its rollback: locks and transactions"


def asked(library: str = SUPABASE, query: str = QUESTION, agent: str | None = None) -> dict[str, Json]:
    found = call("mcp__Context7__query-docs", libraryId=library, query=query)
    return {**found, "agent_id": agent} if agent is not None else found


def by(event: dict[str, Json], agent: str) -> dict[str, Json]:
    return {**event, "agent_id": agent}


def bash(command: str, cwd: Path = ROOT) -> dict[str, Json]:
    return {**call("Bash", command=command), "cwd": str(cwd)}


def decide(event: dict[str, Json], store: Path, now: datetime = NOW) -> str | None:
    return guard.decide(event, store, now)


@pytest.mark.parametrize(
    "event",
    [
        write(MIGRATION, "create table notes ();"),
        edit(MIGRATION, "a", "b"),
        write(ROLLBACK, "drop table notes;"),
        call("MultiEdit", file_path=ROLLBACK, edits=[]),
        bash("supabase migration new add_notes --workdir apps/gantt"),
        bash("supabase --workdir apps/gantt migration list"),
        bash("cd apps/gantt && npx supabase db diff -f notes"),
        bash("supabase db push --dry-run"),
        bash("pnpm exec supabase migration list"),
    ],
)
def test_a_migration_or_rollback_without_a_question_is_sent_to_context7(tmp_path: Path, event: dict[str, Json]) -> None:
    assert decide(event, tmp_path) == guard.REASON


def test_the_refusal_gives_no_facts_only_the_way_to_context7() -> None:
    assert guard.REASON == (
        "A migration or its rollback is written only after asking Context7, every time: its resolve-library-id "
        "for Supabase and for PostgreSQL, then its query-docs on how to do this migration and its rollback "
        "right for the versions in use (locks, transactions, the rows already there, the way back). This hook gives "
        "no facts of its own, since they go stale; ask, then try again."
    )


@pytest.mark.parametrize(
    "tool",
    [
        "mcp__Context7__query-docs",
        "mcp__claude_ai_Context7__query-docs",
        "mcp__claude_ai_Context7_0a1b2c3d__query-docs",
        "mcp__plugin_context7_context7__query-docs",
    ],
)
def test_a_question_to_any_context7_server_counts(tmp_path: Path, tool: str) -> None:
    guard.record(call(tool, libraryId=SUPABASE, query=QUESTION), tmp_path, NOW)
    assert decide(write(MIGRATION, "x"), tmp_path) is None


@pytest.mark.parametrize(
    "tool", ["mcp__docs__query-docs", "mcp__Context7__query-docs-later", "x_mcp__Context7__query-docs"]
)
def test_the_same_question_to_another_tool_does_not_count(tmp_path: Path, tool: str) -> None:
    guard.record(call(tool, libraryId=SUPABASE, query=QUESTION), tmp_path, NOW)
    assert decide(write(MIGRATION, "x"), tmp_path) == guard.REASON


@pytest.mark.parametrize(
    "event",
    [
        write(str(ROOT / "apps/gantt/server/src/wiring.ts"), "x"),
        call("Read", file_path=MIGRATION),
        bash("supabase db reset --workdir apps/gantt"),
        bash("supabase start --workdir apps/gantt"),
        bash('echo "supabase migration new x"'),
        bash("ls apps/gantt/supabase/migrations"),
        bash("git status --short apps/gantt/supabase"),
        bash("grep -rn migration apps/gantt/supabase"),
        bash("supabase"),
        call("Bash", command=7),
    ],
)
def test_anything_else_passes_unasked(tmp_path: Path, event: dict[str, Json]) -> None:
    assert decide(event, tmp_path) is None


def test_a_relative_path_is_read_from_the_folder_the_call_runs_in(tmp_path: Path) -> None:
    event = {**edit("supabase/migrations/20261217180000_add_notes.sql", "a", "b"), "cwd": str(ROOT / "apps/gantt")}
    assert decide(event, tmp_path) == guard.REASON
    assert decide(edit("supabase/migrations/x.sql", "a", "b"), tmp_path) is None  # no folder: the repository's root


def test_a_path_in_another_letter_case_is_the_same_file(tmp_path: Path) -> None:
    migration = str(ROOT / "apps/gantt/Supabase/Migrations/20261217180000_add_notes.sql")
    assert decide(write(migration, "select 1;"), tmp_path) == guard.REASON
    assert decide(edit(str(ROOT / "APPS/GANTT/SUPABASE/ROLLBACKS/x.sql"), "a", "b"), tmp_path) == guard.REASON


def test_a_question_about_migrations_lets_the_same_agent_write_one(tmp_path: Path) -> None:
    guard.record(asked(), tmp_path, NOW)
    assert decide(write(MIGRATION, "create table notes ();"), tmp_path) is None
    assert decide(bash("supabase migration new add_notes"), tmp_path) is None


@pytest.mark.parametrize(
    "case",
    [
        ("/websites/postgresql_17", "how to roll back an ALTER TABLE", None),
        (SUPABASE, "revert a deployed schema change", None),
        (SUPABASE, "the down step of a schema change", None),
        ("/vercel/next.js", "migration from pages to app router", guard.REASON),
        (SUPABASE, "how sign-in with Google works", guard.REASON),
        (SUPABASE, "markdown in the docs", guard.REASON),
    ],
)
def test_only_a_question_on_supabase_or_postgresql_migrations_counts(
    tmp_path: Path, case: tuple[str, str, str | None]
) -> None:
    library, query, answer = case
    guard.record(asked(library, query), tmp_path, NOW)
    assert decide(write(ROLLBACK, "drop table notes;"), tmp_path) == answer


def test_a_question_holds_for_an_hour(tmp_path: Path) -> None:
    guard.record(asked(), tmp_path, NOW)
    assert decide(write(MIGRATION, "x"), tmp_path, NOW + timedelta(minutes=59)) is None
    assert decide(write(MIGRATION, "x"), tmp_path, NOW + timedelta(minutes=61)) == guard.REASON


def test_each_agent_asks_for_itself(tmp_path: Path) -> None:
    guard.record(asked(agent="worker-1"), tmp_path, NOW)
    assert decide(by(write(MIGRATION, "x"), "worker-1"), tmp_path) is None
    assert decide(write(MIGRATION, "x"), tmp_path) == guard.REASON  # the main session did not ask
    assert decide(by(write(MIGRATION, "x"), "worker-2"), tmp_path) == guard.REASON
    other = {**write(MIGRATION, "x"), "session_id": "session-2"}
    assert decide(other, tmp_path) == guard.REASON


def test_only_a_context7_question_is_recorded(tmp_path: Path) -> None:
    guard.record(call("mcp__Context7__resolve-library-id", libraryName="supabase", query=QUESTION), tmp_path, NOW)
    guard.record(call("mcp__Context7__query-docs", libraryId=7, query=QUESTION), tmp_path, NOW)
    assert list(tmp_path.iterdir()) == []


def test_a_mark_that_does_not_read_as_a_time_counts_as_no_question(tmp_path: Path) -> None:
    guard.record(asked(), tmp_path, NOW)
    (mark,) = tmp_path.iterdir()
    mark.write_text("not a time", encoding="utf-8")
    assert decide(write(MIGRATION, "x"), tmp_path) == guard.REASON


def test_a_mark_is_named_so_that_no_session_id_can_leave_the_folder(tmp_path: Path) -> None:
    event = {**asked(), "session_id": "../../escape", "agent_id": "a/b"}
    guard.record(event, tmp_path / "marks", NOW)
    assert [p.name for p in (tmp_path / "marks").iterdir()] == ["______escape-a_b"]


def run(mode: str, event: dict[str, Json], monkeypatch: pytest.MonkeyPatch) -> tuple[int, str]:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
    out = io.StringIO()
    monkeypatch.setattr("sys.stdout", out)
    return guard.main(["migration_docs_guard.py", mode]), out.getvalue()


def test_main_records_a_question_and_then_lets_the_migration_through(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(guard, "STORE", tmp_path)
    code, answer = run("hook", write(MIGRATION, "x"), monkeypatch)
    assert code == 0
    assert reason_of(answer) == guard.REASON
    assert run("record", asked(), monkeypatch) == (0, "")
    assert run("hook", write(MIGRATION, "x"), monkeypatch) == (0, "")
    assert [p.name for p in tmp_path.iterdir()] == [f"{SESSION}-main"]


def test_main_without_a_mode_prints_its_usage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(guard, "STORE", tmp_path)
    assert run("other", asked(), monkeypatch) == (2, "")
