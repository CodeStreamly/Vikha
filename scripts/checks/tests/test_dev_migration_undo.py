# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A migration being written is undone in the development database only, as the app's role, by its rollback file."""

from __future__ import annotations

import subprocess
from pathlib import Path

import dev_migration_undo
import pytest

VERSION = "20261218125027_workspace_members"
DROP = "drop table if exists public.things;\n"


def make_copy(root: Path, team: str = "./.workspace/team", rollback: str | None = DROP) -> Path:
    """A repository root holding the gantt app's env file, its password and, unless None, the rollback of VERSION."""
    gantt = root / "apps/gantt"
    (gantt / "supabase/rollbacks").mkdir(parents=True)
    (gantt / ".secrets").mkdir()
    (gantt / ".env").write_text(f"# development\nVIKHA_TEAM={team}\n", encoding="utf-8")
    (gantt / ".secrets/db_password").write_text("s3cret\n", encoding="utf-8")
    if rollback is not None:
        (gantt / f"supabase/rollbacks/{VERSION}.sql").write_text(rollback, encoding="utf-8")
    return root


class FakeDocker:
    """Docker as a test sees it: each call kept with its password, answered as told."""

    def __init__(self, answer: tuple[bool, str] = (True, "")) -> None:
        self.calls: list[tuple[list[str], str]] = []
        self.answer = answer

    def __call__(self, call: list[str], password: str) -> tuple[bool, str]:
        self.calls.append((call, password))
        return self.answer


def test_the_rollback_and_the_history_line_run_in_one_call_as_the_apps_role(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = FakeDocker()
    assert dev_migration_undo.undo(make_copy(tmp_path), VERSION, fake) == 0
    sql = (
        f"-- dev_migration_undo {VERSION}\n"
        f"drop table if exists public.things;\nDELETE FROM public.schema_migrations WHERE version = '{VERSION}';"
    )
    assert fake.calls == [
        (
            [
                "docker", "exec", "-u", "postgres", "-e", "PGPASSWORD", "supabase_db_vikha-dev",
                "psql", "-X", "-q", "-h", "127.0.0.1", "-U", "vikha", "-d", "postgres", "-v", "ON_ERROR_STOP=1",
                "-c", sql,
            ],
            "s3cret",
        )
    ]  # fmt: skip
    assert f"Undone {VERSION} in the development database" in capsys.readouterr().out


@pytest.mark.parametrize(
    "case",
    [
        ("workspace_members", "./.workspace/team", "x", "`workspace_members` is not a migration's version"),
        (f"{VERSION}; drop", "./.workspace/team", "x", "is not a migration's version"),
        (VERSION, "/Users/pm/acme/team", "x", "VIKHA_TEAM=/Users/pm/acme/team, not ./.workspace/team"),
        (
            VERSION,
            "./.workspace/team",
            None,
            f"the rollback {{root}}/apps/gantt/supabase/rollbacks/{VERSION}.sql is missing",
        ),
    ],
)
def test_a_wrong_version_a_team_copy_or_no_rollback_is_refused_before_docker_runs(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], case: tuple[str, str, str | None, str]
) -> None:
    version, team, rollback, said = case
    fake = FakeDocker()
    assert dev_migration_undo.undo(make_copy(tmp_path, team, rollback), version, fake) == 1
    assert fake.calls == []
    assert said.format(root=tmp_path) in capsys.readouterr().err


def test_a_rollback_that_starts_with_a_psql_command_still_reaches_the_server_as_sql(tmp_path: Path) -> None:
    """psql runs a `-c` string that starts with a backslash as its own command (`\\!` runs a program): it never may."""
    fake = FakeDocker()
    assert dev_migration_undo.undo(make_copy(tmp_path, rollback="\\! touch /tmp/owned\n"), VERSION, fake) == 0
    sent = fake.calls[0][0][-1]
    assert sent.splitlines()[:2] == [f"-- dev_migration_undo {VERSION}", "\\! touch /tmp/owned;"]


def test_a_rollback_that_is_a_link_is_refused(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = make_copy(tmp_path, rollback=None)
    (tmp_path / "elsewhere.sql").write_text("drop table public.payments;", encoding="utf-8")
    (root / f"apps/gantt/supabase/rollbacks/{VERSION}.sql").symlink_to(tmp_path / "elsewhere.sql")
    assert dev_migration_undo.undo(root, VERSION, FakeDocker()) == 1
    assert "is missing or not a plain file" in capsys.readouterr().err


def test_a_failed_rollback_is_said_with_the_databases_reason(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = FakeDocker((False, "ERROR:  workspace_members holds 1 row(s)"))
    assert dev_migration_undo.undo(make_copy(tmp_path), VERSION, fake) == 1
    assert f"{VERSION} was not undone: ERROR:  workspace_members holds 1 row(s)" in capsys.readouterr().err


def test_docker_gets_the_password_in_its_environment_and_its_answer_is_read(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str | None] = []

    def fake_run(call: list[str], *, env: dict[str, str], **_: object) -> subprocess.CompletedProcess[str]:
        seen.append(env.get("PGPASSWORD"))
        return subprocess.CompletedProcess(call, 1, "", "no such container\n")

    monkeypatch.setattr(subprocess, "run", fake_run)
    assert dev_migration_undo.docker(["docker", "exec"], "s3cret") == (False, "no such container")
    assert seen == ["s3cret"]


def test_docker_that_does_not_answer_is_a_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    def slow(call: list[str], **_: object) -> subprocess.CompletedProcess[str]:
        raise subprocess.TimeoutExpired(call, 30)

    monkeypatch.setattr(subprocess, "run", slow)
    assert dev_migration_undo.docker(["docker"], "") == (False, "docker did not answer within 30 s")


def test_the_command_takes_exactly_one_version(capsys: pytest.CaptureFixture[str]) -> None:
    assert dev_migration_undo.main([]) == 2
    assert "dev_migration_undo.py <version>" in capsys.readouterr().err
