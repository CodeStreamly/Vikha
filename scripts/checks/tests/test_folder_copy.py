# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The team file and the payments file of a copy's folder reach the app whoever owns them on the machine.

`team/` and `finance/` are the person's (install.sh, 0700), so on Linux the app's user (10001) cannot open them. The
service `folder-copy` of deploy/compose.yaml reads both as root and keeps a copy of each file, owned by the app, in
the volumes the app mounts: before the app starts, and again whenever the person edits, adds or removes one. Its
script is taken from the compose file as written and run in `sh` on throwaway folders; `install` (giving a file to
another user needs root) and `sleep` are stubs on PATH. No Docker runs here.
"""

from __future__ import annotations

import os
import re
import signal
import subprocess
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

from parsing import group
from repo import ROOT
from shellstubs import calls
from shellstubs import install as put_stubs

COPY = ROOT / "deploy/compose.yaml"
STUBS = {
    "install": '#!/bin/sh\n[ ! -e "$STUB_REFUSES" ] || exit 1\necho "$1 $2 $3 $4 $5 $6" >> "$STUB_LOG"\ncp "$7" "$8"\n',
    "sleep": "#!/bin/sh\nexec /bin/sleep 0.05\n",
}


def service(name: str) -> str:
    """A service's lines: from its name to the next service or top-level key."""
    found = re.search(rf"^  {name}:\n((?:    .*\n|\n)*)", COPY.read_text(encoding="utf-8"), re.MULTILINE)
    assert found is not None, f"{COPY} has no service {name}"
    return group(found)


def script(root: Path) -> str:
    """The service's command as the shell runs it, its container paths moved under the folder given."""
    written = service("folder-copy").split("      - |\n", 1)[1]
    lines = [line[8:] for line in written.splitlines() if line.startswith(" " * 8)]
    return re.sub(r"(?<![\w/])/(from|to|tmp)/", rf"{root}/\1/", "\n".join(lines).replace("$$", "$"))


def until(holds: Callable[[], bool]) -> bool:
    """Whether it comes to hold within ten seconds."""
    deadline = time.monotonic() + 10
    while not holds() and time.monotonic() < deadline:
        time.sleep(0.02)
    return holds()


@contextmanager
def running(root: Path) -> Iterator[None]:
    """The service over `<root>/from`, `to` and `tmp`, stopped at the end as Docker stops it."""
    for name in ("from/team", "from/finance", "to/team", "to/finance", "tmp"):
        (root / name).mkdir(parents=True, exist_ok=True)
    env = {**os.environ, **put_stubs(root, STUBS), "STUB_REFUSES": str(root / "refuses")}
    ran = subprocess.Popen(["sh", "-c", script(root)], env=env, start_new_session=True)
    try:
        yield
    finally:
        ran.send_signal(signal.SIGTERM)
        assert ran.wait(timeout=10) == 0


def reads(path: Path, text: str) -> Callable[[], bool]:
    """Whether the file holds the text."""
    return lambda: path.exists() and path.read_text(encoding="utf-8") == text


def test_both_files_are_the_app_s_to_read_before_the_service_is_healthy(tmp_path: Path) -> None:
    (tmp_path / "from/team").mkdir(parents=True)
    (tmp_path / "from/team/config.toml").write_text('timezone = "Europe/Lisbon"\n')
    (tmp_path / "from/finance").mkdir()
    (tmp_path / "from/finance/payments.json").write_text("{}\n")
    with running(tmp_path):
        assert until((tmp_path / "tmp/handed").exists)
        assert reads(tmp_path / "to/team/config.toml", 'timezone = "Europe/Lisbon"\n')()
        assert reads(tmp_path / "to/finance/payments.json", "{}\n")()
    assert calls(tmp_path) == ["-m 0400 -o 10001 -g 10001"] * 2


def test_a_file_edited_added_or_removed_later_follows(tmp_path: Path) -> None:
    team, handed = tmp_path / "from/team/config.toml", tmp_path / "to/team/config.toml"
    with running(tmp_path):
        assert until((tmp_path / "tmp/handed").exists)
        assert not handed.exists()
        team.write_text("week = 1\n")
        assert until(reads(handed, "week = 1\n"))
        team.write_text("week = 2\n")
        assert until(reads(handed, "week = 2\n"))
        team.unlink()
        assert until(lambda: not handed.exists())


def test_a_file_that_cannot_be_handed_over_keeps_the_last_copy_and_the_service_unhealthy(tmp_path: Path) -> None:
    team, handed = tmp_path / "from/team/config.toml", tmp_path / "to/team/config.toml"
    healthy = tmp_path / "tmp/handed"
    with running(tmp_path):
        assert until(healthy.exists)
        team.write_text("week = 1\n")
        assert until(reads(handed, "week = 1\n"))
        (tmp_path / "refuses").touch()
        team.write_text("week = 2\n")
        assert until(lambda: not healthy.exists())
        assert reads(handed, "week = 1\n")()
        (tmp_path / "refuses").unlink()
        assert until(reads(handed, "week = 2\n"))
        assert until(healthy.exists)


def test_the_service_reads_the_folders_as_root_and_cannot_write_them() -> None:
    copier = service("folder-copy")
    assert 'user: "0:0"' in copier
    assert "- ./team:/from/team:ro\n" in copier
    assert "- ./finance:/from/finance:ro\n" in copier
    assert "- team:/to/team\n" in copier
    assert "- finance:/to/finance\n" in copier
    assert 'test: ["CMD", "test", "-f", "/tmp/handed"]\n' in copier


def test_the_app_starts_after_the_files_are_handed_over_and_reads_the_copies() -> None:
    app = service("gantt")
    assert "folder-copy:\n        condition: service_healthy\n" in app
    assert "- team:/team:ro\n" in app
    assert "- finance:/finance:ro\n" in app
    assert "./team" not in app
    assert "./finance" not in app
