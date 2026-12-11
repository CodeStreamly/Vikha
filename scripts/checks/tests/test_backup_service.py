"""The `backup` service of apps/gantt/compose.yaml (VK-39): a dump once a day and at a stop, never of an empty schema.

Its shell script is taken from the compose file as it is and run for real in `sh`, on a throwaway folder;
`pg_isready`, `pg_dump` and `psql` are stubs on PATH. A dump of a wiped database would become the newest one and
`scripts/restore.sh` would load nothing back, so an empty `public` is never dumped.
"""

from __future__ import annotations

import os
import signal
import subprocess
import time
from pathlib import Path

from repo import ROOT

STUBS = {
    "pg_isready": "#!/bin/sh\nexit 0\n",
    "psql": '#!/bin/sh\necho psql >> "$STUB_LOG"\necho "$STUB_TABLES"\n',
    "pg_dump": '#!/bin/sh\nfor a in "$@"; do case "$a" in --file=*) echo dump > "${a#--file=}" ;; esac; done\n',
}


def service_script(tmp_path: Path) -> str:
    """The backup service's command, with compose's `$$` undone and its container paths moved under tmp_path."""
    lines = (ROOT / "apps/gantt/compose.yaml").read_text(encoding="utf-8").splitlines()
    start = lines.index("  backup:")
    body = lines.index("      - |", start) + 1
    end = next(i for i in range(body, len(lines)) if lines[i] and not lines[i].startswith(" " * 8))
    script = "\n".join(line[8:] for line in lines[body:end]).replace("$$", "$")
    (tmp_path / "secret").write_text("pw\n")
    moved = {"/backups": tmp_path / "backups", "/run/secrets/db_password": tmp_path / "secret"}
    container_tmp = {"/tmp/pgpass": tmp_path / "pgpass"}  # noqa: S108 - the container's path, replaced, never used
    for inside, outside in {**moved, **container_tmp}.items():
        script = script.replace(inside, str(outside))
    return script


def run_then_stop(tmp_path: Path, tables: str) -> list[str]:
    """Start the service with `tables` tables in public, stop it once its first daily dump ran; the dumps made."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, text in STUBS.items():
        (bin_dir / name).write_text(text)
        (bin_dir / name).chmod(0o755)
    (tmp_path / "backups").mkdir()
    log = tmp_path / "calls.log"
    env = os.environ | {"PATH": f"{bin_dir}:{os.environ['PATH']}", "STUB_LOG": str(log), "STUB_TABLES": tables}
    service = subprocess.Popen(["sh", "-c", service_script(tmp_path)], env=env, start_new_session=True)
    deadline = time.monotonic() + 10
    while not log.exists() and time.monotonic() < deadline:
        time.sleep(0.05)
    time.sleep(0.3)  # past the daily dump, into the wait
    service.send_signal(signal.SIGTERM)
    assert service.wait(timeout=10) == 0
    os.killpg(service.pid, signal.SIGKILL)  # the background sleep the wait left behind
    return sorted(path.name for path in (tmp_path / "backups").iterdir())


def test_a_database_with_tables_is_dumped_daily_and_at_the_stop(tmp_path: Path) -> None:
    dumps = run_then_stop(tmp_path, "3")
    assert len(dumps) == 2
    assert dumps[0].endswith("-stop.dump")
    assert not dumps[1].endswith("-stop.dump")


def test_an_empty_public_is_never_dumped(tmp_path: Path) -> None:
    assert run_then_stop(tmp_path, "0") == []
