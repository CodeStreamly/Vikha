# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The `backup` service (VK-39, VK-40): a dump once a day and at a stop, never of an empty schema.

Development (apps/gantt/compose.yaml) and a team's copy (deploy/compose.yaml) run the same script; it is taken from
each compose file as it is and run for real in `sh`, on a throwaway folder; `pg_isready`, `pg_dump` and `psql` are
stubs on PATH. A dump of a wiped database would become the newest one and `scripts/restore.sh` would load nothing
back, so an empty `public` is never dumped.
"""

from __future__ import annotations

import os
import signal
import subprocess
import time
from pathlib import Path

import pytest
from repo import ROOT

STUBS = {
    "pg_isready": "#!/bin/sh\nexit 0\n",
    "psql": '#!/bin/sh\necho psql >> "$STUB_LOG"\necho "$STUB_TABLES"\n',
    "pg_dump": '#!/bin/sh\nfor a in "$@"; do case "$a" in --file=*) echo dump > "${a#--file=}" ;; esac; done\n',
    "sleep": "#!/bin/sh\nexec /bin/sleep 2\n",  # the service's 10-minute wait ends on its own, leaving nothing behind
}
COMPOSE_FILES = ["apps/gantt/compose.yaml", "deploy/compose.yaml"]


def compose_script(compose: str) -> str:
    """The backup service's command in a compose file, as written there (compose's `$$` kept)."""
    lines = (ROOT / compose).read_text(encoding="utf-8").splitlines()
    start = lines.index("  backup:")
    body = lines.index("      - |", start) + 1
    end = next(i for i in range(body, len(lines)) if lines[i] and not lines[i].startswith(" " * 8))
    return "\n".join(line[8:] for line in lines[body:end])


def service_script(tmp_path: Path, compose: str) -> str:
    """The command with compose's `$$` undone and its container paths moved under tmp_path."""
    script = compose_script(compose).replace("$$", "$")
    (tmp_path / "secret").write_text("pw\n")
    moved = {"/backups": tmp_path / "backups", "/run/secrets/db_password": tmp_path / "secret"}
    container_tmp = {"/tmp/pgpass": tmp_path / "pgpass"}  # noqa: S108 - the container's path, replaced, never used
    for inside, outside in {**moved, **container_tmp}.items():
        script = script.replace(inside, str(outside))
    return script


def run_then_stop(tmp_path: Path, tables: str, compose: str) -> list[str]:
    """Start the service with `tables` tables in public, stop it once its first daily dump ran; the dumps made."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, text in STUBS.items():
        (bin_dir / name).write_text(text)
        (bin_dir / name).chmod(0o755)
    (tmp_path / "backups").mkdir()
    log = tmp_path / "calls.log"
    stubs = {"PATH": f"{bin_dir}:{os.environ['PATH']}", "STUB_LOG": str(log), "STUB_TABLES": tables}
    env = os.environ | stubs | {"PGHOST": "db-host"}
    service = subprocess.Popen(["sh", "-c", service_script(tmp_path, compose)], env=env, start_new_session=True)
    deadline = time.monotonic() + 10
    while not log.exists() and time.monotonic() < deadline:
        time.sleep(0.05)
    time.sleep(0.3)  # past the daily dump, into the wait
    service.send_signal(signal.SIGTERM)
    assert service.wait(timeout=10) == 0
    return sorted(path.name for path in (tmp_path / "backups").iterdir())


@pytest.mark.parametrize("compose", COMPOSE_FILES)
def test_a_database_with_tables_is_dumped_daily_and_at_the_stop(tmp_path: Path, compose: str) -> None:
    dumps = run_then_stop(tmp_path, "3", compose)
    assert len(dumps) == 2
    assert dumps[0].endswith("-stop.dump")
    assert not dumps[1].endswith("-stop.dump")
    assert (tmp_path / "pgpass").read_text() == "db-host:5432:postgres:vikha:pw\n"  # the host the service names


@pytest.mark.parametrize("compose", COMPOSE_FILES)
def test_the_password_file_names_the_port_the_service_gives(
    tmp_path: Path, compose: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("PGPORT", "63222")
    run_then_stop(tmp_path, "3", compose)
    assert (tmp_path / "pgpass").read_text() == "db-host:63222:postgres:vikha:pw\n"


@pytest.mark.parametrize("compose", COMPOSE_FILES)
def test_an_empty_public_is_never_dumped(tmp_path: Path, compose: str) -> None:
    assert run_then_stop(tmp_path, "0", compose) == []


CLOCK_STUBS = {
    # the calendar day comes from a file the test turns over; every other date format is the real one
    "date": '#!/bin/sh\nif [ "$1" = "+%Y-%m-%d" ]; then cat "$STUB_DAY"; else exec /bin/date "$@"; fi\n',
    # a short wait passes at once; a day-long one outlasts the test, as Docker's VM may not count a laptop's sleep
    "sleep": '#!/bin/sh\nif [ "$1" -le 900 ]; then exec /bin/sleep 0.05; fi\nexec /bin/sleep 15\n',
}


def wait_for(path: Path) -> None:
    """Until the file exists, at most ten seconds."""
    deadline = time.monotonic() + 10
    while not path.exists() and time.monotonic() < deadline:
        time.sleep(0.05)


@pytest.mark.parametrize("compose", COMPOSE_FILES)
def test_a_new_calendar_day_brings_its_dump_however_long_the_wait_slept(tmp_path: Path, compose: str) -> None:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, text in (STUBS | CLOCK_STUBS).items():
        (bin_dir / name).write_text(text)
        (bin_dir / name).chmod(0o755)
    backups = tmp_path / "backups"
    backups.mkdir()
    day = tmp_path / "day"
    day.write_text("2026-12-01\n")
    stubs = {"PATH": f"{bin_dir}:{os.environ['PATH']}", "STUB_LOG": str(tmp_path / "calls.log"), "STUB_TABLES": "3"}
    env = os.environ | stubs | {"PGHOST": "db-host", "STUB_DAY": str(day)}
    service = subprocess.Popen(["sh", "-c", service_script(tmp_path, compose)], env=env, start_new_session=True)
    wait_for(backups / "gantt-2026-12-01.dump")
    day.write_text("2026-12-02\n")
    wait_for(backups / "gantt-2026-12-02.dump")
    service.send_signal(signal.SIGTERM)
    assert service.wait(timeout=10) == 0
    daily = sorted(path.name for path in backups.iterdir() if not path.name.endswith("-stop.dump"))
    assert daily == ["gantt-2026-12-01.dump", "gantt-2026-12-02.dump"]


@pytest.mark.parametrize("compose", COMPOSE_FILES)
def test_a_database_filled_later_the_same_day_gets_that_day_s_dump(tmp_path: Path, compose: str) -> None:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    # the table count comes from a file the test fills, as a seed loads tables after the service started
    late_psql = {"psql": '#!/bin/sh\necho psql >> "$STUB_LOG"\ncat "$STUB_TABLES_FILE"\n'}
    for name, text in (STUBS | CLOCK_STUBS | late_psql).items():
        (bin_dir / name).write_text(text)
        (bin_dir / name).chmod(0o755)
    backups = tmp_path / "backups"
    backups.mkdir()
    (tmp_path / "day").write_text("2026-12-01\n")
    tables = tmp_path / "tables"
    tables.write_text("0\n")
    log = tmp_path / "calls.log"
    stubs = {"PATH": f"{bin_dir}:{os.environ['PATH']}", "STUB_LOG": str(log), "STUB_TABLES_FILE": str(tables)}
    env = os.environ | stubs | {"PGHOST": "db-host", "STUB_DAY": str(tmp_path / "day")}
    service = subprocess.Popen(["sh", "-c", service_script(tmp_path, compose)], env=env, start_new_session=True)
    wait_for(log)
    tables.write_text("3\n")
    wait_for(backups / "gantt-2026-12-01.dump")
    service.send_signal(signal.SIGTERM)
    assert service.wait(timeout=10) == 0
    daily = sorted(path.name for path in backups.iterdir() if not path.name.endswith("-stop.dump"))
    assert daily == ["gantt-2026-12-01.dump"]


def test_development_and_a_copy_run_the_same_backup_script() -> None:
    assert compose_script("deploy/compose.yaml") == compose_script("apps/gantt/compose.yaml")
