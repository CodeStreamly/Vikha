# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which dump is the newest (#710): the name decides alone, for a folder that was copied has every file's time from the
moment of the copy. The later day; within a day the last stop's, and the daily one only when nothing stopped that day.
scripts/backups.sh, and what a person is told by those who use it."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from shellstubs import calls
from test_backups import bash, check, copy_of_restore, make_dumps, plain_env, restore, stubs
from test_install_from import new_copy, old_copy, run

COPIED = 1_800_000_000


def newest(folder: Path) -> str:
    """The name of the dump scripts/backups.sh takes in this folder."""
    return Path(bash(f'newest_dump "{folder}"', plain_env()).stdout.strip()).name


def test_the_later_day_in_the_name_wins_over_a_later_file(tmp_path: Path) -> None:
    make_dumps(tmp_path, "gantt-2026-12-24-190000-stop.dump", "gantt-2026-12-23.dump", "gantt-2026-11-30.dump")
    assert newest(tmp_path) == "gantt-2026-12-24-190000-stop.dump"


def test_a_day_s_stop_dump_wins_over_its_daily_one_whose_file_is_two_seconds_newer(tmp_path: Path) -> None:
    stop, daily = make_dumps(tmp_path, "gantt-2026-12-24-190000-stop.dump", "gantt-2026-12-24.dump")
    os.utime(stop, (COPIED, COPIED))
    os.utime(daily, (COPIED + 2, COPIED + 2))
    assert newest(tmp_path) == "gantt-2026-12-24-190000-stop.dump"


def test_of_two_stops_in_a_day_the_later_time_in_the_name_wins_over_a_later_file(tmp_path: Path) -> None:
    make_dumps(tmp_path, "gantt-2026-12-11-190000-stop.dump", "gantt-2026-12-11-090000-stop.dump")
    assert newest(tmp_path) == "gantt-2026-12-11-190000-stop.dump"


def test_a_later_day_s_daily_dump_wins_over_a_stop_of_the_day_before(tmp_path: Path) -> None:
    make_dumps(tmp_path, "gantt-2026-12-12.dump", "gantt-2026-12-11-190000-stop.dump")
    assert newest(tmp_path) == "gantt-2026-12-12.dump"


@pytest.mark.parametrize(
    "name",
    ["gantt-2026-12-30-101010-before-1.6.0.dump", "gantt-2026-12-30 copy.dump", "gantt-last.dump", "gantt-.dump"],
)
def test_a_name_of_another_shape_is_not_taken(tmp_path: Path, name: str) -> None:
    make_dumps(tmp_path, "gantt-2026-12-11.dump", name)
    assert newest(tmp_path) == "gantt-2026-12-11.dump"
    (tmp_path / "gantt-2026-12-11.dump").unlink()
    assert bash(f'newest_dump "{tmp_path}"', plain_env()).returncode == 1


def test_the_restore_says_the_day_in_the_name(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2026-12-11-090000-stop.dump")
    done = restore(copy_of_restore(tmp_path), stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path / "dumps")))
    assert "restore: the newest dump is gantt-2026-12-11-090000-stop.dump, of 2026-12-11\n" in done.stdout
    assert "loaded gantt-2026-12-11-090000-stop.dump (of 2026-12-11)" in done.stdout


def test_the_restore_takes_the_dump_a_person_names_whatever_its_name(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2026-12-10-101010-before-seed.dump", "gantt-2026-12-11.dump")
    named = tmp_path / "dumps/gantt-2026-12-10-101010-before-seed.dump"
    done = restore(copy_of_restore(tmp_path), stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path / "dumps")), str(named))
    assert "loaded gantt-2026-12-10-101010-before-seed.dump (of 2026-12-10)" in done.stdout
    assert [line for line in calls(tmp_path) if line.startswith("cp ")] == [
        f"cp {named} supabase_db_vikha-dev:/tmp/vikha-restore.dump"
    ]


def test_the_restore_of_a_dump_that_is_not_there_starts_nothing(tmp_path: Path) -> None:
    done = restore(copy_of_restore(tmp_path), stubs(tmp_path, None, VIKHA_BACKUPS=str(tmp_path)), "none.dump")
    assert (done.returncode, "no dump at none.dump" in done.stderr) == (1, True)
    assert calls(tmp_path) == []


def test_the_stage_says_the_day_in_the_name(tmp_path: Path) -> None:
    make_dumps(tmp_path / "dumps", "gantt-2026-12-11.dump")
    done = check(stubs(tmp_path, "costs 3\n", VIKHA_BACKUPS=str(tmp_path / "dumps")))
    assert "restore: loading gantt-2026-12-11.dump (of 2026-12-11) into" in done.stdout


def test_a_copy_whose_only_dumps_are_an_update_s_has_none_to_start_from(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    for dump in (old / "backups").iterdir():
        dump.unlink()
    make_dumps(old / "backups", "gantt-2026-12-11-101010-before-1.5.0.dump")
    said = run(folder, "--from", str(old)).stdout
    assert "the old copy left no dump" in said
    assert "gantt-2026-12-11-101010-before-1.5.0.dump, made before an update, is not loaded" in said
    assert "VIKHA_VERSION=1.6.0\n" in (folder / ".env").read_text()
