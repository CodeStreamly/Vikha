# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A team's copy moves to another release in one command (VK-40): deploy/upgrade.sh.

The script runs for real, in bash, over a throwaway copy's folder; `docker` and `curl` are stubs on PATH that log
every call (with the VIKHA_VERSION the call was given) and answer as the test says. No container, image or database
is touched.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from repo import ROOT
from shellstubs import calls as logged
from shellstubs import install

SCRIPT = ROOT / "deploy/upgrade.sh"
# Answers, by what the call holds: a failed pull when asked, the database's container, the dump pg_dump writes into
# the copy's backups/, pg_restore's table of contents.
DOCKER = """#!/bin/sh
printf '%s|%s\\n' "${VIKHA_VERSION:-}" "$*" >> "$STUB_LOG"
case "$*" in
  *" pull "*) exit "${STUB_PULL_FAILS:-0}" ;;
  *"ps -q db"*) echo db-container ;;
  *pg_dump*) for a in "$@"; do case "$a" in --file=/backups/*) echo dump > "$STUB_BACKUPS/${a#--file=/backups/}" ;;
             esac; done ;;
  *--list*) printf '217; 1259 16390 TABLE public payments vikha\\n' ;;
esac
exit 0
"""
ENV = "COMPOSE_PROJECT_NAME=vikha-acme\nVIKHA_VERSION=0.4.0\nVIKHA_PORT=63310\nJIRA_PROJECT=DEMO\n"


def copy_folder(tmp_path: Path, env: str = ENV) -> Path:
    """A copy's folder: its .env and an empty backups/."""
    folder = tmp_path / "copy"
    (folder / "backups").mkdir(parents=True)
    (folder / ".env").write_text(env)
    return folder


def upgrade(
    tmp_path: Path, *args: str, health: str = "0.5.0", curl: str = "", **extra: str
) -> subprocess.CompletedProcess[str]:
    """Run deploy/upgrade.sh with the stubs; /health answers `ok` with the version `health` (or `curl` answers)."""
    curl = curl or f'#!/bin/sh\necho \'{{"status":"ok","version":"{health}","build":"x"}}\'\n'
    env = {k: v for k, v in os.environ.items() if k != "VIKHA_VERSION"} | install(
        tmp_path, {"docker": DOCKER, "curl": curl}
    )
    env |= {"STUB_BACKUPS": str(tmp_path / "copy/backups"), "VIKHA_UPGRADE_WAIT": "1"}
    return subprocess.run(["bash", str(SCRIPT), *args], capture_output=True, text=True, env=env | extra, check=False)


def calls(tmp_path: Path) -> list[str]:
    """Every docker call as `<VIKHA_VERSION given>|<arguments after the compose file>`, in order."""
    return [line.replace(f" --file {ROOT}/deploy/compose.yaml", "") for line in logged(tmp_path)]


def test_an_upgrade_dumps_then_starts_the_new_image_and_records_its_version(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.5.0", str(folder))
    assert done.returncode == 0, done.stderr
    project = f"|compose --project-directory {folder}"
    assert calls(tmp_path) == [
        f"0.5.0{project} pull gantt",
        f"{project} up -d --wait db backup",
        f"{project} stop gantt",
        calls(tmp_path)[3],
        f"0.5.0{project} up -d gantt",
    ]
    assert calls(tmp_path)[3].startswith(f"{project} exec -T backup pg_dump --format=custom --schema=public --file=")
    assert [path.name.endswith("-before-0.5.0.dump") for path in (folder / "backups").iterdir()] == [True]
    assert (folder / ".env").read_text() == ENV.replace("VIKHA_VERSION=0.4.0", "VIKHA_VERSION=0.5.0")
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.5.0; open https://vikha-team.local"


def test_an_upgrade_names_the_address_the_copy_s_env_gives_it(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path, env=ENV + "VIKHA_DOMAIN='acme-vikha.local'\n")
    done = upgrade(tmp_path, "0.5.0", str(folder))
    assert done.returncode == 0, done.stderr
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.5.0; open https://acme-vikha.local"


def test_a_failed_start_restores_the_dump_and_starts_the_previous_image(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.5.0", str(folder), health="0.4.0")  # the new image never answers as 0.5.0
    assert done.returncode == 4  # the updater reads 4 as «rolled back»
    assert "0.5.0 did not start; the copy runs 0.4.0 again" in done.stderr
    project = f"|compose --project-directory {folder}"
    after = calls(tmp_path)[calls(tmp_path).index(f"0.5.0{project} up -d gantt") + 1 :]
    assert after[0] == f"{project} stop gantt"
    assert after[2].startswith(
        "|exec db-container psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -c DROP SCHEMA"
    )
    loads = [line for line in after if "--use-list" in line]
    assert loads == [
        (
            "|exec db-container pg_restore --username=postgres --dbname=postgres --single-transaction "
            "--use-list=/tmp/vikha-restore.list --no-owner --no-acl --role=vikha /tmp/vikha-restore.dump"
        )
    ]
    assert after[-1] == f"{project} up -d gantt"  # no VIKHA_VERSION given: compose takes .env's, the previous one
    assert (folder / ".env").read_text() == ENV


def test_each_stage_is_announced_for_the_updater_in_order(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.5.0", str(folder))
    steps = [line for line in done.stdout.splitlines() if line.startswith("upgrade: step ")]
    assert steps == ["upgrade: step download", "upgrade: step backup", "upgrade: step restart"]


def test_the_updater_names_the_compose_file_and_where_health_answers(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    curl = '#!/bin/sh\nprintf \'curl %s\\n\' "$*" >> "$STUB_LOG"\necho \'{"status":"ok","version":"0.5.0"}\'\n'
    compose_file = str(folder / "compose.yaml")
    health = "http://gantt:8080/health"
    done = upgrade(tmp_path, "0.5.0", str(folder), curl=curl, VIKHA_COMPOSE_FILE=compose_file, VIKHA_HEALTH_URL=health)
    assert done.returncode == 0, done.stderr
    log = logged(tmp_path)
    assert log[0] == f"0.5.0|compose --project-directory {folder} --file {compose_file} pull gantt"
    assert [line for line in log if line.startswith("curl ")] == [
        f"curl --silent --fail --max-time 2 --header Host: 127.0.0.1 {health}"
    ]


def test_a_failed_pull_changes_nothing(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.5.0", str(folder), STUB_PULL_FAILS="1")
    assert done.returncode == 1
    assert [line.split(" ")[-2:] for line in calls(tmp_path)] == [["pull", "gantt"]]
    assert list((folder / "backups").iterdir()) == []
    assert (folder / ".env").read_text() == ENV


def test_the_version_must_look_like_a_release(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    for wrong in ("latest", "0.5", "0.5.0;rm"):
        done = upgrade(tmp_path, wrong, str(folder))
        assert (done.returncode, done.stderr.split(":")[0]) == (2, "usage")
    assert calls(tmp_path) == []


def test_the_same_version_is_left_alone(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.4.0", str(folder))
    assert (done.returncode, done.stdout.strip()) == (0, "upgrade: the copy already runs 0.4.0")
    assert calls(tmp_path) == []


def test_a_folder_without_a_version_is_not_a_copy(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path, env="JIRA_PROJECT=DEMO\n")
    done = upgrade(tmp_path, "0.5.0", str(folder))
    assert done.returncode == 1
    assert "names no VIKHA_VERSION" in done.stderr
    assert calls(tmp_path) == []
