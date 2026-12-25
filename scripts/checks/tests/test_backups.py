# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The restore after a Docker cleaning (VK-39): scripts/backups.sh, scripts/restore.sh and the stage `restore`.

The scripts run for real, in bash, on throwaway folders; `docker`, `supabase` and the app role's script are stubs on
PATH that log every call and answer as the test says. No container, no database and no real dump is touched.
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

LIBRARY = ROOT / "scripts/backups.sh"
# Answers, by what the call holds: the psql row count, pg_restore's table of contents, `docker info`.
DOCKER = """#!/bin/sh
printf '%s\\n' "$*" >> "$STUB_LOG"
case "$*" in
  info*) exit "${STUB_DOCKER_DOWN:-0}" ;;
  *has_function_privilege*) echo 0 ;;
  *psql*) [ -f "$STUB_TABLES" ] && cat "$STUB_TABLES" ;;
  *--list*) printf '%s\\n' "$STUB_TOC" ;;
esac
exit 0
"""
# pg_restore --list: the schema `public` itself (both spellings of its grants), then a table, its rows, its grants.
TOC = """;
; Archive created at 2026-12-11 03:00:00 UTC
3; 2615 2200 SCHEMA - public pg_database_owner
4; 0 0 COMMENT - SCHEMA public pg_database_owner
5; 0 0 ACL - SCHEMA public pg_database_owner
6; 0 0 ACL - public pg_database_owner
217; 1259 16390 TABLE public payments vikha
3400; 0 16390 TABLE DATA public payments vikha
3401; 0 0 ACL public payments vikha"""


def bash(script: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    """Run bash code with the library sourced."""
    code = f'set -euo pipefail\nsource "{LIBRARY}"\n{script}'
    return subprocess.run(["bash", "-c", code], capture_output=True, text=True, env=env, check=False)


def plain_env(**extra: str) -> dict[str, str]:
    """The environment with no VIKHA_BACKUPS of the machine's own, plus the given values."""
    env = {k: v for k, v in os.environ.items() if k != "VIKHA_BACKUPS"}
    return env | extra


def make_dumps(folder: Path, *names: str) -> list[Path]:
    """Dump files in the folder, each one second newer than the one before."""
    folder.mkdir(parents=True, exist_ok=True)
    made = []
    for age, name in enumerate(reversed(names)):
        path = folder / name
        path.write_text("dump\n")
        os.utime(path, (1_800_000_000 - age, 1_800_000_000 - age))
        made.append(path)
    return list(reversed(made))


def test_the_folder_comes_from_the_workspace_env_with_quotes_taken_off(tmp_path: Path) -> None:
    (tmp_path / "apps/gantt").mkdir(parents=True)
    (tmp_path / "apps/gantt/.env").write_text('VIKHA_SECRETS=/s\nVIKHA_BACKUPS="/b/dumps"\n')
    done = bash(f'backups_folder "{tmp_path}"', plain_env())
    assert done.stdout.strip() == "/b/dumps"


def test_a_relative_folder_in_the_env_file_is_read_from_apps_gantt_as_compose_reads_it(tmp_path: Path) -> None:
    (tmp_path / "apps/gantt").mkdir(parents=True)
    (tmp_path / "apps/gantt/.env").write_text("VIKHA_BACKUPS=./.workspace/backups\n")
    done = bash(f'backups_folder "{tmp_path}"', plain_env())
    assert done.stdout.strip() == f"{tmp_path}/apps/gantt/./.workspace/backups"


def test_an_environment_value_overrides_the_env_file_even_empty(tmp_path: Path) -> None:
    (tmp_path / "apps/gantt").mkdir(parents=True)
    (tmp_path / "apps/gantt/.env").write_text("VIKHA_BACKUPS=/b/dumps\n")
    assert bash(f'backups_folder "{tmp_path}"', plain_env(VIKHA_BACKUPS="/elsewhere")).stdout.strip() == "/elsewhere"
    assert bash(f'backups_folder "{tmp_path}"', plain_env(VIKHA_BACKUPS="")).stdout.strip() == ""


def test_no_env_file_means_no_folder(tmp_path: Path) -> None:
    done = bash(f'backups_folder "{tmp_path}"', plain_env())
    assert (done.returncode, done.stdout.strip()) == (0, "")


def test_any_existing_folder_is_taken_where_the_workspace_chose_it(tmp_path: Path) -> None:
    inside = new_repo(tmp_path / "repo") / "dumps"  # even inside a git repository: the workspace's own choice
    inside.mkdir()
    done = bash(f'check_folder "{inside}"', plain_env())
    assert done.returncode == 0
    assert done.stderr == ""
    (inside.parent / ".gitignore").write_text("dumps/\n")
    assert bash(f'check_folder "{inside}"', plain_env()).returncode == 0


def test_a_missing_folder_is_refused_and_an_outside_one_taken(tmp_path: Path) -> None:
    assert "No dump folder" in bash(f'check_folder "{tmp_path / "none"}"', plain_env()).stderr
    assert bash(f'check_folder "{tmp_path}"', plain_env()).returncode == 0


def test_the_newest_dump_is_the_last_written_not_the_last_by_name(tmp_path: Path) -> None:
    _, newest = make_dumps(tmp_path, "gantt-2026-12-11.dump", "gantt-2026-12-11-090000-stop.dump")
    (tmp_path / "notes.txt").write_text("not a dump\n")
    assert bash(f'newest_dump "{tmp_path}"', plain_env()).stdout.strip() == str(newest)


def test_a_folder_without_a_dump_has_no_newest(tmp_path: Path) -> None:
    done = bash(f'newest_dump "{tmp_path}"', plain_env())
    assert done.returncode == 1
    assert "No gantt-*.dump" in done.stderr


WRITTEN = 1_800_000_000  # when make_dumps writes its newest dump
DAYS = 86_400


def test_a_dump_two_days_old_is_fresh_and_a_second_more_is_stale(tmp_path: Path) -> None:
    (dump,) = make_dumps(tmp_path, "gantt-2027-01-15.dump")
    fresh = bash(f'check_fresh "{dump}" {WRITTEN + 2 * DAYS}', plain_env())
    stale = bash(f'check_fresh "{dump}" {WRITTEN + 2 * DAYS + 1}', plain_env())
    assert (fresh.returncode, stale.returncode) == (0, 1)
    assert "The newest dump gantt-2027-01-15.dump was written " in stale.stderr
    assert "more than two days ago: the backup service is not writing dumps" in stale.stderr


def test_the_restore_list_leaves_out_only_the_schema_public_itself() -> None:
    done = bash('restore_list <<< "$STUB_TOC"', plain_env(STUB_TOC=TOC))
    kept = done.stdout.splitlines()
    assert [line for line in kept if "SCHEMA" in line] == []
    assert [line.split("; ")[0] for line in kept if line[:1].isdigit()] == ["217", "3400", "3401"]


@pytest.mark.parametrize("step", ["cp ", "pg_restore --list", "cat > ", "--use-list", "--single-transaction"])
def test_a_load_that_fails_at_any_step_says_so_to_a_caller_without_errexit(tmp_path: Path, step: str) -> None:
    refusing = DOCKER.replace('case "$*" in\n', f'case "$*" in\n  *"{step}"*) exit 1 ;;\n')
    env = plain_env(**install(tmp_path, {"docker": refusing}), STUB_TOC=TOC, STUB_TABLES="")
    code = f'source "{LIBRARY}"; restore_into db "$1" postgres --role=vikha'  # as install.sh prints it: no `set -e`
    done = subprocess.run(["bash", "-c", code, "_", "a.dump"], capture_output=True, text=True, env=env, check=False)
    assert done.returncode == 1
    assert step in calls(tmp_path)[-1]  # nothing runs after the step that failed


def stubs(tmp_path: Path, tables: str | None, **extra: str) -> dict[str, str]:
    """PATH with a logging `docker` and `supabase`; psql answers `tables` (None: no table)."""
    answer = tmp_path / "tables.txt"
    if tables is not None:
        answer.write_text(tables)
    env = plain_env(**install(tmp_path, {"docker": DOCKER, "supabase": SUPABASE}))
    return env | {"STUB_TABLES": str(answer), "STUB_TOC": TOC, "VIKHA_NOW": str(WRITTEN)} | extra


def copy_of_restore(tmp_path: Path) -> Path:
    """A checkout with restore.sh, its library and a stub of the app role's script, in a git repository."""
    root = new_repo(tmp_path / "checkout")
    (root / "scripts").mkdir()
    for name in ("restore.sh", "backups.sh"):
        shutil.copy(ROOT / "scripts" / name, root / "scripts" / name)
    (root / "apps/gantt/supabase").mkdir(parents=True)
    (root / "apps/gantt/supabase/app-role.sh").write_text('printf "app-role\\n" >> "$STUB_LOG"\n')
    return root


def restore(root: Path, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    """Run the copy's scripts/restore.sh."""
    return subprocess.run(
        ["bash", str(root / "scripts/restore.sh")], capture_output=True, text=True, env=env, check=False
    )


def test_restore_loads_the_newest_dump_into_an_empty_database_then_starts_the_app(tmp_path: Path) -> None:
    root = copy_of_restore(tmp_path)
    make_dumps(tmp_path / "dumps", "gantt-2026-12-10.dump", "gantt-2026-12-11-090000-stop.dump")
    done = restore(root, stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path / "dumps")))
    assert done.returncode == 0, done.stderr
    assert "the newest dump is gantt-2026-12-11-090000-stop.dump" in done.stdout
    steps = [line.split()[0] if line.startswith(("supabase", "app-role")) else line for line in calls(tmp_path)]
    assert steps[:2] == ["supabase", "app-role"]
    loads = [line for line in calls(tmp_path) if "--use-list" in line]
    assert loads == [
        (
            "exec supabase_db_vikha-dev pg_restore --use-list=/tmp/vikha-restore.list --no-owner --no-acl --role=vikha "
            "--file=/tmp/vikha-restore.sql /tmp/vikha-restore.dump"
        )
    ]  # --no-acl: the dump's ALTER DEFAULT PRIVILEGES FOR ROLE postgres is refused to vikha and fails the load
    assert [line.split("--username=")[1] for line in calls(tmp_path) if "--single-transaction" in line] == [
        "supabase_admin --dbname=postgres --single-transaction --file=/tmp/vikha-restore.sql --file=-"
    ]
    assert calls(tmp_path)[-1].startswith("compose up -d --build")
    assert done.stdout.splitlines()[-1] == "restore: the app is starting at https://vikha-dev.local"


def test_restore_refuses_a_database_that_already_holds_tables(tmp_path: Path) -> None:
    root = copy_of_restore(tmp_path)
    make_dumps(tmp_path / "dumps", "gantt-2026-12-11.dump")
    done = restore(root, stubs(tmp_path, "payments 12\n", VIKHA_BACKUPS=str(tmp_path / "dumps")))
    assert done.returncode == 1
    assert "nothing was loaded" in done.stderr
    assert [line for line in calls(tmp_path) if "pg_restore" in line or line.startswith("compose")] == []


def test_restore_without_a_dump_folder_starts_nothing(tmp_path: Path) -> None:
    root = copy_of_restore(tmp_path)
    done = restore(root, stubs(tmp_path, None, VIKHA_BACKUPS=""))
    assert done.returncode == 1
    assert "VIKHA_BACKUPS is not set" in done.stderr
    assert calls(tmp_path) == []


def check(env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    """Run the stage `restore` as quality.sh does."""
    script = ROOT / "scripts/checks/restore_check.sh"
    return subprocess.run(["bash", str(script)], capture_output=True, text=True, env=env, check=False)


def test_the_stage_skips_where_no_dump_folder_is_configured(tmp_path: Path) -> None:
    done = check(stubs(tmp_path, None, VIKHA_BACKUPS=""))
    assert done.returncode == 0
    assert "skipped (0 checked): no dump folder here" in done.stdout
    assert calls(tmp_path) == []


def test_the_stage_skips_without_docker_and_names_the_dump(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2026-12-11.dump")
    done = check(stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path / "dumps"), STUB_DOCKER_DOWN="1"))
    assert done.returncode == 0
    assert "Docker does not answer, so no throwaway database for gantt-2026-12-11.dump" in done.stdout


def test_the_stage_fails_when_the_configured_folder_holds_no_dump(tmp_path: Path) -> None:
    (tmp_path / "dumps").mkdir()
    done = check(stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path / "dumps")))
    assert done.returncode == 1
    assert "No gantt-*.dump" in done.stderr


def test_the_stage_counts_the_tables_and_rows_of_the_restored_dump(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2026-12-11.dump")
    done = check(stubs(tmp_path, "costs 3\npayments 12\n", VIKHA_BACKUPS=str(tmp_path / "dumps")))
    assert done.returncode == 0, done.stderr
    assert done.stdout.splitlines()[-1] == "restore: gantt-2026-12-11.dump restores: 2 tables, 15 rows (1 file checked)"
    assert any(line.startswith("rm -f vikha-restore-check-") for line in calls(tmp_path))
    loads = [line.split(" pg_restore ", 1)[1] for line in calls(tmp_path) if "--use-list" in line]
    assert loads == [  # as scripts/restore.sh loads it: as the app's role, which may not alter another role's grants
        (
            "--use-list=/tmp/vikha-restore.list --no-owner --no-acl --role=vikha "
            "--file=/tmp/vikha-restore.sql /tmp/vikha-restore.dump"
        )
    ]
    assert any("CREATE ROLE vikha NOLOGIN" in line for line in calls(tmp_path))


def test_the_stage_fails_on_a_stale_dump_before_any_container_starts(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2027-01-15.dump")
    later = str(WRITTEN + 3 * DAYS)
    done = check(stubs(tmp_path, "payments 1\n", VIKHA_BACKUPS=str(tmp_path / "dumps"), VIKHA_NOW=later))
    assert done.returncode == 1
    assert "more than two days ago" in done.stderr
    assert [line for line in calls(tmp_path) if line.startswith("run ")] == []


def test_the_stage_without_docker_skips_even_a_stale_dump(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2027-01-15.dump")
    later = str(WRITTEN + 3 * DAYS)
    env = stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path / "dumps"), VIKHA_NOW=later, STUB_DOCKER_DOWN="1")
    assert check(env).returncode == 0


def test_the_stage_fails_when_the_dump_loads_no_table(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2026-12-11.dump")
    done = check(stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path / "dumps")))
    assert done.returncode == 1
    assert "loaded no table into public" in done.stderr
