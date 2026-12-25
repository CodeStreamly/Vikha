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
# the copy's backups/, pg_restore's table of contents, an edge build's bundle out of its updater image (STUB_EDGE_TAR,
# else a failure), an image's version label (STUB_LABEL), the plan (the file STUB_PLAN) and an app whose version
# STUB_BREAKS does not start; the app's start keeps the .env it was started with, beside the log (`.env`). A compose
# call also logs, beside the log (`.files`), the files Compose takes: those `--file` names, else the working folder's
# compose.yaml and its compose.override.yaml (docs.docker.com/compose/how-tos/multiple-compose-files/merge).
DOCKER = """#!/bin/sh
printf '%s|%s\\n' "${VIKHA_VERSION:-}" "$*" >> "$STUB_LOG"
if [ "$1" = compose ]; then
  taken=""; last=""
  for a in "$@"; do [ "$last" = --file ] && taken="$taken $a"; last="$a"; done
  [ -n "$taken" ] || for f in compose.yaml compose.override.yaml; do [ -f "$f" ] && taken="$taken $PWD/$f"; done
  printf '%s\\n' "${taken# }" >> "$STUB_LOG.files"
fi
case "$*" in
  *" pull "*) exit "${STUB_PULL_FAILS:-0}" ;;
  *"ps -q db"*) echo db-container ;;
  *pg_dump*) for a in "$@"; do case "$a" in --file=/backups/*) echo dump > "$STUB_BACKUPS/${a#--file=/backups/}" ;;
             esac; done ;;
  *--list*) printf '217; 1259 16390 TABLE public payments vikha\\n' ;;
  *"--entrypoint tar"*) [ -n "${STUB_EDGE_TAR:-}" ] && exec cat "$STUB_EDGE_TAR"; exit 1 ;;
  *"image inspect"*) echo "${STUB_LABEL:-0.4.0+abc1234}" ;;
  *upgrade-plan*) [ -n "${STUB_PLAN:-}" ] && { cat > /dev/null; exec cat "$STUB_PLAN"; }
                  [ -z "${STUB_SERVER:-}" ] && { cat > /dev/null; exit 0; }
                  for a in "$@"; do from="${to:-}"; to="$a"; done
                  cd "$STUB_SERVER" && exec node src/main.ts upgrade-plan "$from" "$to" ;;
  *" up -d gantt") cat .env > "$STUB_LOG.env"; [ "${VIKHA_VERSION:-}" = "${STUB_BREAKS:-none}" ] && exit 1 ;;
esac
exit 0
"""
ENV = "COMPOSE_PROJECT_NAME=vikha-acme\nVIKHA_VERSION=0.4.0\nVIKHA_PORT=63310\nJIRA_PROJECT=DEMO\nVIKHA_DOMAIN=acme.local\n"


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


def refusals(tmp_path: Path, folder: Path, versions: tuple[str, ...]) -> list[tuple[int, str]]:
    """The exit code and the first word said for each version the script is given."""
    answers = [upgrade(tmp_path, version, str(folder)) for version in versions]
    return [(done.returncode, done.stderr.split(":")[0]) for done in answers]


def test_an_upgrade_dumps_then_starts_the_new_image_and_records_its_version(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.5.0", str(folder))
    assert done.returncode == 0, done.stderr
    project = f"|compose --project-directory {folder}"
    assert calls(tmp_path) == [
        f"0.5.0{project} pull gantt",
        "|run --rm -i --network none ghcr.io/codestreamly/vikha:0.5.0 node src/main.ts upgrade-plan 0.4.0 0.5.0",
        f"{project} up -d --wait db backup",
        f"{project} stop gantt",
        calls(tmp_path)[4],
        f"0.5.0{project} up -d gantt",
    ]
    assert calls(tmp_path)[4].startswith(f"{project} exec -T backup pg_dump --format=custom --schema=public --file=")
    assert [path.name.endswith("-before-0.5.0.dump") for path in (folder / "backups").iterdir()] == [True]
    assert (folder / ".env").read_text() == ENV.replace("VIKHA_VERSION=0.4.0", "VIKHA_VERSION=0.5.0")
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.5.0; open https://acme.local"


def test_an_upgrade_names_the_address_the_copy_s_env_gives_it(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path, env=ENV.replace("=acme.local", "='acme-vikha.local'"))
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
            "|exec db-container pg_restore --use-list=/tmp/vikha-restore.list --no-owner --no-acl --role=vikha "
            "--file=/tmp/vikha-restore.sql /tmp/vikha-restore.dump"
        )
    ]
    assert [line.split("--username=")[1] for line in after if "--single-transaction" in line] == [
        "postgres --dbname=postgres --single-transaction --file=/tmp/vikha-restore.sql --file=-"
    ]
    assert after[-1] == f"{project} up -d gantt"  # no VIKHA_VERSION given: compose takes .env's, the previous one
    assert (folder / ".env").read_text() == ENV


def test_each_stage_is_announced_for_the_updater_in_order(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.5.0", str(folder))
    steps = [line for line in done.stdout.splitlines() if line.startswith("upgrade: step ")]
    assert steps == ["upgrade: step download", "upgrade: step backup", "upgrade: step restart"]


def test_a_failed_pull_changes_nothing(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    done = upgrade(tmp_path, "0.5.0", str(folder), STUB_PULL_FAILS="1")
    kept = (list((folder / "backups").iterdir()), (folder / ".env").read_text())
    assert (done.returncode, kept) == (1, ([], ENV))
    assert [line.split(" ")[-2:] for line in calls(tmp_path)] == [["pull", "gantt"]]


def test_the_version_must_look_like_a_release(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    answers = refusals(tmp_path, folder, ("latest", "0.5", "0.5.0;rm"))
    assert (answers, calls(tmp_path)) == ([(2, "usage")] * 3, [])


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
