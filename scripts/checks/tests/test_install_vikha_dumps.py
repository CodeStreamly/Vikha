# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which data an old copy comes back with is never left unsaid (#710, AC7): the dumps an update made are named and not
loaded by themselves, and the old copy is said to have written no last dump only when it wrote none
(deploy/install-vikha.sh --from). The machine is install_machine.py's, the old copies the other --from tests'."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from install_machine import STOP_DUMP, VERSION, Machine
from test_install_vikha_from import old_copy
from test_install_vikha_old import EARLIER, running_copy, said_of_the_data

UPDATE = "gantt-2026-12-24-101010-before-1.6.0.dump"


@pytest.fixture(name="machine")
def make_machine(tmp_path: Path) -> Machine:
    """A machine with Docker; the old copy is made by each test."""
    return Machine(tmp_path)


def holds_dumps(old: Path, *names: str) -> None:
    """The old copy's backups/ with these dumps alone, each file's text its name."""
    for dump in (old / "backups").iterdir():
        dump.unlink()
    for name in names:
        (old / "backups" / name).write_text(name)


def loaded(machine: Machine) -> list[str]:
    """The dumps handed to the new copy's database."""
    return [line.split()[2] for line in machine.calls("docker cp ")]


def advised(stderr: str, start: str) -> str:
    """The command a refusal advises, as it is printed, up to the comma after it."""
    return next(line for line in stderr.splitlines() if start in line).split(": ", 2)[2].split(", then run")[0]


def test_ac7_an_update_s_dump_of_a_later_day_is_named_and_said_not_to_be_loaded(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION)
    (old / "backups" / UPDATE).write_text("x")
    result = machine.run("--from", str(old))
    assert EARLIER in said_of_the_data(result.stdout)
    assert loaded(machine) == [f"backups/{EARLIER}"]
    said = next(line for line in result.stdout.splitlines() if UPDATE in line)
    assert "of 2026-12-24" in said
    assert "was not loaded" in said


@pytest.mark.parametrize("day", ["2026-12-19", "2026-12-20"])
def test_ac7_an_update_s_dump_of_no_later_day_is_not_spoken_of(machine: Machine, day: str) -> None:
    old = old_copy(machine.path, VERSION)
    (old / f"backups/gantt-{day}-101010-before-1.6.0.dump").write_text("x")
    result = machine.run("--from", str(old))
    assert (result.returncode, "-before-" in result.stdout) == (0, False)


def test_ac7_an_update_s_dumps_alone_are_named_and_the_command_told_brings_the_newest_back(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION).rename(machine.path / "an old copy").resolve()
    holds_dumps(old, "gantt-2026-12-23-235959-before-1.5.0.dump", UPDATE, "gantt-2026-12-30-mine.dump")
    result = machine.run("--from", str(old))
    assert (result.returncode, machine.is_untouched()) == (1, True)
    assert "has no dump" not in result.stderr
    assert "docker compose" not in result.stderr
    assert f"the newest is {UPDATE}" in result.stderr
    subprocess.run(["bash", "-c", advised(result.stderr, " cp ")], check=True)
    done = machine.run("--from", str(old))
    assert done.returncode == 0, done.stderr
    assert (machine.folder / loaded(machine)[0]).read_text() == UPDATE
    assert (old / "backups" / UPDATE).read_text() == UPDATE


def test_ac7_a_running_copy_with_an_update_s_dumps_alone_is_left_running_and_told_where_to_look(
    machine: Machine,
) -> None:
    old = running_copy(machine)
    holds_dumps(old, UPDATE)
    result = machine.run("--from", str(old))
    assert (result.returncode, machine.is_left_running(), machine.is_untouched()) == (1, True, True)
    assert f"the newest is {UPDATE}" in result.stderr
    assert "has no dump" not in result.stderr
    assert " cp " not in result.stderr
    assert "docker compose stop" not in result.stderr
    assert f"cd {old.resolve()} && docker compose logs backup" in result.stderr


def test_ac7_a_last_dump_that_was_written_is_never_called_missing_nor_passed_over(machine: Machine) -> None:
    old = running_copy(machine).resolve()
    (old / "backups/gantt-2026-12-26.dump").write_text("ahead")
    result = machine.run("--from", str(old))
    assert result.returncode == 1
    assert "wrote no dump" not in result.stderr
    assert f"wrote {STOP_DUMP} as it stopped, and gantt-2026-12-26.dump is of a later day" in result.stderr
    assert machine.calls("up in") == [f"up in {old} as "]
    assert not machine.folder.exists()
    # Out of it, as it says.
    subprocess.run(["bash", "-c", advised(result.stderr, " mv ")], check=True)
    machine.env["STUB_DUMP"] = "gantt-2026-12-25-120500-stop.dump"
    assert machine.run("--from", str(old)).returncode == 0
    assert loaded(machine) == ["backups/gantt-2026-12-25-120500-stop.dump"]
    assert (old / "gantt-2026-12-26.dump").read_text() == "ahead"


def test_ac7_a_last_dump_of_a_copy_that_had_no_stop_dump_is_loaded(machine: Machine) -> None:
    old = running_copy(machine)
    holds_dumps(old, "gantt-2026-12-25.dump")
    assert machine.run("--from", str(old)).returncode == 0
    assert loaded(machine) == [f"backups/{STOP_DUMP}"]
