# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Development on the demo studio in one command (VK-40, #256): scripts/seed.sh.

The script runs for real, in bash, in a throwaway checkout; `docker`, `supabase` and `curl` are stubs on PATH that
log every call and answer as the test says. No container, database or folder of the machine is touched.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest
from gitrepo import new_repo
from repo import ROOT
from shellstubs import SUPABASE, calls, install

# Answers by what the call holds: the rows of each table, where Docker is, the dump, the workspaces the app holds.
DOCKER = """#!/bin/sh
case "$*" in
  *information_schema*) echo "the rows counted" >> "$STUB_LOG"; printf '%s' "$STUB_TABLES"; exit 0 ;;
esac
printf '%s\\n' "$*" >> "$STUB_LOG"
case "$*" in
  "context inspect"*) echo "$STUB_DOCKER_AT" ;;
  *pg_dump*) printf 'the dump'; exit "$STUB_DUMP_EXIT" ;;
  *"FROM public.workspaces"*) echo "$STUB_HELD" ;;
esac
exit 0
"""
ANSWERS = {
    "STUB_TABLES": "",
    "STUB_DOCKER_AT": "unix:///var/run/docker.sock",
    "STUB_DUMP_EXIT": "0",
    "STUB_HELD": "0",
}
ENV = (ROOT / "apps/gantt/.env.example").read_text(encoding="utf-8")
HELD = {"STUB_TABLES": "payments 3\nworkspaces 1\n"}
LOCAL = "context inspect --format {{.Endpoints.docker.Host}}"
COMPOSE = "compose --project-name vikha-dev --file compose.yaml"
EXEC = "exec supabase_db_vikha-dev"
STOP = f"{COMPOSE} stop gantt backup"
DROP = f"{EXEC} psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -c DROP OWNED BY vikha"
STARTED = [
    f"{COMPOSE} run --rm --no-deps -T gantt rm -rf /data/jira",
    "app-role supabase_db_vikha-dev",
    f"{COMPOSE} up -d --build",
    "exec supabase_db_vikha-dev psql -X -q -At -U supabase_admin -d postgres -c SELECT count(*) FROM public.workspaces",
]


def checkout(tmp_path: Path, env: str | None = ENV) -> Path:
    """A checkout with seed.sh, a stub of the app role's script and apps/gantt/.env (None: no file)."""
    root = new_repo(tmp_path / "checkout")
    (root / "scripts").mkdir()
    for name in ("seed.sh", "backups.sh"):
        shutil.copy(ROOT / "scripts" / name, root / "scripts" / name)
    gantt = root / "apps/gantt"
    (gantt / "supabase").mkdir(parents=True)
    (gantt / "supabase/app-role.sh").write_text('printf "app-role %s\\n" "$VIKHA_SUPABASE_DB" >> "$STUB_LOG"\n')
    if env is not None:
        (gantt / ".env").write_text(env)
    return root


def seed(root: Path, typed: str = "", **over: str) -> subprocess.CompletedProcess[str]:
    """Run the checkout's scripts/seed.sh with the stubs, this typed into it."""
    stubs = install(root.parent, {"docker": DOCKER, "supabase": SUPABASE, "curl": "#!/bin/sh\nexit 0\n"})
    env = os.environ | stubs | ANSWERS | over
    script = root / "scripts/seed.sh"
    return subprocess.run(["bash", str(script)], input=typed, capture_output=True, text=True, env=env, check=False)


def dumps(root: Path) -> list[Path]:
    """The dumps the checkout holds, in name order."""
    return sorted((root / "apps/gantt/.workspace/backups").iterdir())


def test_a_new_checkout_starts_empty_for_the_first_sign_in_and_is_asked_nothing(tmp_path: Path) -> None:
    root = checkout(tmp_path)
    done = seed(root)
    gantt = root / "apps/gantt"
    assert (done.returncode, done.stderr) == (0, "")
    assert "the first person to sign in makes the demo studio" in done.stdout
    assert calls(tmp_path) == [LOCAL, f"supabase start --workdir {gantt}", "the rows counted", STOP, *STARTED]
    folders = sorted(path.name for path in (gantt / ".workspace").iterdir())
    assert folders == ["backups", "finance", "secrets", "team"]
    assert len((gantt / ".secrets/db_password").read_text()) == 44  # 32 random bytes in base64
    assert dumps(root) == []


def test_data_already_there_is_shown_dumped_and_dropped_once_the_person_types_replace(tmp_path: Path) -> None:
    root = checkout(tmp_path)
    done = seed(root, "replace\n", **HELD)
    dumped = f"{EXEC} pg_dump --username=supabase_admin --role=vikha --format=custom --schema=public postgres"
    assert done.returncode == 0, done.stderr
    assert "  payments 3\n  workspaces 1\n" in done.stdout
    assert calls(tmp_path)[2:] == ["the rows counted", STOP, dumped, DROP, *STARTED]
    kept = dumps(root)
    assert [path.read_text() for path in kept] == ["the dump"]
    assert kept[0].match("gantt-*-before-seed.dump")
    assert str(kept[0]) in done.stdout


@pytest.mark.parametrize("typed", ["", "\n", "yes\n"])
def test_data_already_there_stays_when_the_person_types_anything_else(tmp_path: Path, typed: str) -> None:
    done = seed(checkout(tmp_path), typed, **HELD)
    assert done.returncode == 1
    assert "seed: nothing was deleted" in done.stderr
    assert calls(tmp_path)[2:] == ["the rows counted"]


def test_nothing_is_dropped_when_the_dump_fails(tmp_path: Path) -> None:
    root = checkout(tmp_path)
    done = seed(root, "replace\n", **(HELD | {"STUB_DUMP_EXIT": "1"}))
    assert done.returncode == 1
    assert "the dump failed, so nothing was deleted" in done.stderr
    assert (DROP in calls(tmp_path), dumps(root)) == (False, [])


@pytest.mark.parametrize("where", ["tcp://10.0.0.1:2375", "ssh://dana@acme.example", ""])
def test_a_docker_on_another_machine_is_refused(tmp_path: Path, where: str) -> None:
    done = seed(checkout(tmp_path), "replace\n", **(HELD | {"STUB_DOCKER_AT": where}))
    assert done.returncode == 1
    assert "is not on this machine" in done.stderr
    assert calls(tmp_path) == [LOCAL]


def test_folders_and_a_database_named_in_the_shell_are_not_followed(tmp_path: Path) -> None:
    root = checkout(tmp_path)
    acme = tmp_path / "acme"
    named = {"VIKHA_BACKUPS": str(acme), "VIKHA_SUPABASE_DB": "vikha-db-1"}
    done = seed(root, "replace\n", **(HELD | named))
    assert done.returncode == 0, done.stderr
    assert (len(dumps(root)), acme.exists()) == (1, False)
    assert [call for call in calls(tmp_path) if "vikha-db-1" in call] == []


def test_a_workspace_the_settings_made_instead_of_the_demo_fails_saying_what_to_take_out(tmp_path: Path) -> None:
    done = seed(checkout(tmp_path), STUB_HELD="1")
    assert done.returncode == 1
    assert "apps/gantt/.workspace/team/config.toml" in done.stderr
    assert "makes the demo studio" not in done.stdout


def test_a_checkout_running_another_workspace_is_never_touched(tmp_path: Path) -> None:
    root = checkout(tmp_path, "VIKHA_TEAM=/Users/someone/team\n")
    done = seed(root, "replace\n", **HELD)
    assert done.returncode == 1
    assert "VIKHA_TEAM=/Users/someone/team, not ./.workspace/team" in done.stderr
    assert calls(tmp_path) == []
    assert not (root / "apps/gantt/.workspace").exists()


def test_an_env_file_of_the_retired_seed_is_told_the_two_lines_to_change(tmp_path: Path) -> None:
    done = seed(checkout(tmp_path, "VIKHA_TEAM=./seed/team\nVIKHA_FINANCE=./seed/finance\n"))
    assert done.returncode == 1
    assert "VIKHA_TEAM=./.workspace/team and VIKHA_FINANCE=./.workspace/finance" in done.stderr
    assert calls(tmp_path) == []


def test_a_checkout_without_an_env_file_is_told_to_copy_the_example(tmp_path: Path) -> None:
    done = seed(checkout(tmp_path, None))
    assert done.returncode == 1
    assert "VIKHA_TEAM=<none>" in done.stderr
    assert "cp apps/gantt/.env.example apps/gantt/.env" in done.stderr
    assert calls(tmp_path) == []
