# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A loaded dump leaves the functions and sequences of `public` with the privileges the migrations leave them with.

A dump is loaded without its grants, and a migration it records as run does not run again, so `restore_into`
(scripts/backups.sh) ends every load with the statements of the migration that sets those privileges, in the load's
own transaction. `docker` is a stub that keeps what the loading psql reads; the statements are proven on a real
PostgreSQL by the stage `restore` (restore_check.sh), whose answer to them is checked here too.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest
from repo import ROOT
from shellstubs import calls, install

LIBRARY = ROOT / "scripts/backups.sh"
MIGRATION = ROOT / "apps/gantt/supabase/migrations/20261217190242_close_functions_to_every_role.sql"
DOCKER = """#!/bin/sh
printf '%s\\n' "$*" >> "$STUB_LOG"
case "$*" in
  *--single-transaction*) cat > "$STUB_LOG.read" ;;
  *has_function_privilege*) echo "$STUB_OPEN" ;;
  *table_name*) echo "payments 12" ;;
  *--list*) echo "217; 1259 16390 TABLE public payments vikha" ;;
esac
"""


def environment(tmp_path: Path, **extra: str) -> dict[str, str]:
    """The machine's environment with the stub `docker` first on PATH, plus the given values."""
    return {**os.environ, **install(tmp_path, {"docker": DOCKER}), **extra}


def statements(sql: str) -> str:
    """The SQL without its comment lines, its words one space apart."""
    return " ".join(" ".join(line for line in sql.splitlines() if not line.startswith("--")).split())


def test_a_load_ends_with_the_migration_s_own_statements_in_the_same_transaction(tmp_path: Path) -> None:
    code = f'source "{LIBRARY}"; restore_into db a.dump postgres --role=vikha'
    subprocess.run(["bash", "-c", code], check=True, capture_output=True, env=environment(tmp_path))
    assert calls(tmp_path)[-3:-1] == [
        (
            "exec db pg_restore --use-list=/tmp/vikha-restore.list --no-owner --no-acl --role=vikha"
            " --file=/tmp/vikha-restore.sql /tmp/vikha-restore.dump"
        ),
        (
            "exec -i db psql -X -q -v ON_ERROR_STOP=1 --username=postgres --dbname=postgres --single-transaction"
            " --file=/tmp/vikha-restore.sql --file=-"
        ),
    ]
    read = (tmp_path / "calls.log.read").read_text(encoding="utf-8")
    assert statements(read) == statements(MIGRATION.read_text(encoding="utf-8"))


@pytest.mark.parametrize(("open_functions", "code"), [("0", 0), ("2", 1)])
def test_the_stage_fails_when_another_role_may_run_a_function(tmp_path: Path, open_functions: str, code: int) -> None:
    dumps = tmp_path / "dumps"
    dumps.mkdir()
    (dumps / "gantt-2026-12-11.dump").write_text("dump\n")
    env = environment(tmp_path, VIKHA_BACKUPS=str(dumps), STUB_OPEN=open_functions)
    script = ROOT / "scripts/checks/restore_check.sh"
    done = subprocess.run(["bash", str(script)], capture_output=True, text=True, env=env, check=False)
    said = "restore: 2 functions of public may be run by a role other than the app's\n"
    assert (done.returncode, said in done.stderr) == (code, open_functions == "2")
    assert any("CREATE ROLE anon NOLOGIN" in line for line in calls(tmp_path))
