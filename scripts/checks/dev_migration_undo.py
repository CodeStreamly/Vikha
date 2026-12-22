# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Undo a migration in the local development database, so a migration still being written can be changed and applied.

The app applies `apps/gantt/supabase/migrations/` at its start and records each in `schema_migrations`. A migration
changed after the running app applied it leaves the old table behind, and the app keeps the old shape. Only the app's
role (`vikha`) owns its tables, and the sandboxed agent reaches neither that role nor the database's port. This
command runs outside the sandbox by its exact form (`.claude/settings.json` → `sandbox.excludedCommands`) from the
repository's root. It runs the migration's rollback file (`apps/gantt/supabase/rollbacks/<version>.sql`) and removes
the migration's line from `schema_migrations`, in one transaction. The app applies the migration again at its next
start.

Only the development stack is touched: the container `supabase_db_vikha-dev`, and only where `apps/gantt/.env` is the
development one (`VIKHA_TEAM=./.workspace/team`, as `scripts/seed.sh` checks). The SQL runs as `vikha` with its
password (`apps/gantt/.secrets/db_password`, passed in the environment, never on a command line). The rollback file is
the agent's to write, so it gets no more than the app itself has: psql takes it with `-c` behind a comment line, so
the string never starts with a backslash and psql sends it whole to the server, where a backslash command is no
command (psql's documentation, `-c`); psql runs as the container's unprivileged `postgres` user and connects over TCP
as `vikha`, never as a superuser.

    .venv/bin/python scripts/checks/dev_migration_undo.py <version>      e.g. 20261218125027_workspace_members
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

from dev_env import settings
from repo import ROOT
from tasks_board import TIMEOUT

CONTAINER = "supabase_db_vikha-dev"
VERSION = re.compile(r"\d{14}_[a-z0-9_]+")
DEVELOPMENT_TEAM = "./.workspace/team"
KEPT = ("PATH", "HOME", "USER", "LANG", "LC_ALL", "TMPDIR", "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG")

Run = Callable[[list[str], str], tuple[bool, str]]


class RefusedError(Exception):
    """A reason this command does nothing: the copy, the version or a file is not what it must be."""


def docker(call: list[str], password: str) -> tuple[bool, str]:
    """Whether the docker call succeeded and what it said, with the password only in its environment."""
    env = {name: os.environ[name] for name in KEPT if name in os.environ} | {"PGPASSWORD": password}
    try:
        done = subprocess.run(call, capture_output=True, check=False, text=True, timeout=TIMEOUT, env=env)  # noqa: S603
    except subprocess.TimeoutExpired as error:
        return False, f"docker did not answer within {error.timeout:.0f} s"
    return done.returncode == 0, (done.stdout if done.returncode == 0 else done.stderr).strip()


def plain_text(path: Path, what: str) -> str:
    """The text of a plain file (no link), else the refusal that names it."""
    if path.is_symlink() or not path.is_file():
        message = f"{what} {path} is missing or not a plain file"
        raise RefusedError(message)
    return path.read_text(encoding="utf-8")


def statement(root: Path, version: str) -> str:
    """The SQL to run: the rollback file, then the migration's line taken out of the history."""
    if not VERSION.fullmatch(version):
        message = f"`{version}` is not a migration's version (`<14 digits>_<snake_case>`)"
        raise RefusedError(message)
    gantt = root / "apps/gantt"
    team = settings(plain_text(gantt / ".env", "the env file")).get("VIKHA_TEAM")
    if team != DEVELOPMENT_TEAM:
        message = f"apps/gantt/.env has VIKHA_TEAM={team}, not {DEVELOPMENT_TEAM}: this is not the development copy"
        raise RefusedError(message)
    undo = plain_text(gantt / f"supabase/rollbacks/{version}.sql", "the rollback")
    head = f"-- dev_migration_undo {version}\n"  # psql runs a -c string that starts with a backslash as its own command
    return f"{head}{undo.rstrip().rstrip(';')};\nDELETE FROM public.schema_migrations WHERE version = '{version}';"


def undo(root: Path, version: str, run: Run = docker) -> int:
    """Roll the migration back in the development database; exit 1, saying why, when it is refused or fails."""
    try:
        sql = statement(root, version)
        password = plain_text(root / "apps/gantt/.secrets/db_password", "the database password").strip()
    except RefusedError as refused:
        print(f"migration undo: {refused}", file=sys.stderr)
        return 1
    call = ["docker", "exec", "-u", "postgres", "-e", "PGPASSWORD", CONTAINER]
    call += ["psql", "-X", "-q", "-h", "127.0.0.1", "-U", "vikha", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql]
    done, said = run(call, password)
    if not done:
        print(f"migration undo: {version} was not undone: {said}", file=sys.stderr)
        return 1
    print(f"Undone {version} in the development database; the app applies it again at its next start.")
    return 0


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    return undo(ROOT, argv[0])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
