# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A run that was cut off is finished by the same command (#710), at the name and the address that were asked, also where
an earlier copy, its folder deleted by hand, left its containers in Docker under the same path
(deploy/install-vikha.sh). The machine is install_machine.py's."""

from __future__ import annotations

from pathlib import Path

import pytest
from install_machine import VERSION, Machine
from test_install_vikha_from import old_copy

ASKED = ("--name", "vikha-2", "--address", "vikha-2.local")
CUT = 'case "$*" in *{at}*) echo cut >&2; exit 1 ;; esac\nexec {real} "$@"'


@pytest.fixture(name="machine")
def make_machine(tmp_path: Path) -> Machine:
    """A machine with Docker, and what an earlier copy in the default folder left there."""
    machine = Machine(tmp_path)
    machine.holds("containers", f"exited|vikha|vikha.local|{machine.folder}|vikha-gantt-1")
    machine.holds("volumes", "vikha_db")
    return machine


def cut(machine: Machine, name: str, text: str, *options: str) -> None:
    """The command run with one of the machine's own commands failing, which is then itself again."""
    machine.fake(name, text)
    result = machine.run(*options)
    assert (result.returncode, (machine.folder / ".vikha-installing").exists()) == (1, True)
    (machine.path / "bin" / name).unlink()


def is_finished_as_asked(machine: Machine, *options: str) -> None:
    """The same command again installs the copy at the name and the address asked, and nowhere else."""
    result = machine.run(*options)
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines()[-1] == "Vikha is running. Open https://vikha-2.local"
    assert {"VIKHA_DOMAIN=vikha-2.local", "COMPOSE_PROJECT_NAME=vikha-2"} <= set(machine.env_lines())
    assert {line.split(" as ")[1] for line in machine.calls("up in")} == {"vikha-2"}
    assert not (machine.folder / ".vikha-installing").exists()


def test_ac5_a_run_cut_off_before_there_are_settings_is_finished_by_the_same_command(machine: Machine) -> None:
    cut(machine, "openssl", "exit 1", *ASKED)
    assert not (machine.folder / ".env").exists()
    is_finished_as_asked(machine, *ASKED)


@pytest.mark.parametrize("setting", ["VIKHA_PORT", "VIKHA_DOMAIN"])
def test_ac5_a_run_cut_off_among_its_settings_is_finished_by_the_same_command(machine: Machine, setting: str) -> None:
    cut(machine, "sed", CUT.format(at=f"{setting}=", real="/usr/bin/sed"), *ASKED)
    assert (machine.folder / ".env").exists()
    is_finished_as_asked(machine, *ASKED)


def test_ac5_the_name_and_the_address_are_the_first_settings_written(machine: Machine) -> None:
    cut(machine, "sed", CUT.format(at="VIKHA_PORT=", real="/usr/bin/sed"), *ASKED)
    assert {"VIKHA_DOMAIN=vikha-2.local", "COMPOSE_PROJECT_NAME=vikha-2"} <= set(machine.env_lines())


def test_ac7_a_run_cut_off_while_the_old_copy_s_dumps_are_copied_is_finished_by_the_same_command(
    machine: Machine,
) -> None:
    options = ("--from", str(old_copy(machine.path, VERSION)), *ASKED)
    cut(machine, "cp", CUT.format(at="backups", real="/bin/cp"), *options)
    is_finished_as_asked(machine, *options)
    assert len(machine.calls("docker cp backups/gantt-2026-12-20-182018-stop.dump ")) == 1


def test_ac5_a_copy_started_by_hand_after_a_run_that_was_cut_off_is_known_by_its_own_name(machine: Machine) -> None:
    machine.run(*ASKED)
    before = (machine.folder / ".env").read_bytes()
    (machine.folder / ".vikha-installing").write_text("\nvikha-2\n")
    machine.holds("containers", f"exited|vikha-2|vikha-2.local|{machine.folder}|vikha-2-gantt-1")
    assert "is installed in" in machine.run().stdout
    assert (machine.folder / ".env").read_bytes() == before


@pytest.mark.parametrize(
    ("line", "started"),
    [
        ("COMPOSE_PROJECT_NAME=acme", ("acme", True)),
        ("COMPOSE_PROJECT_NAME=acme", ("vikha", False)),
        ('export COMPOSE_PROJECT_NAME = "acme" # ours', ("acme", True)),
        ('export COMPOSE_PROJECT_NAME = "acme" # ours', ("vikha", False)),
        ("", ("vikha", True)),
        ("", ("acme", False)),
    ],
)
def test_ac5_a_copy_whose_mark_names_nothing_is_known_by_the_name_in_its_settings(
    machine: Machine, line: str, started: tuple[str, bool]
) -> None:
    project, is_there = started
    machine.run(*ASKED)
    settings = machine.folder / ".env"
    settings.write_text(settings.read_text().replace("COMPOSE_PROJECT_NAME=vikha-2", line))
    (machine.folder / ".vikha-installing").write_text("")
    machine.holds("containers", f"exited|{project}|{project}.local|{machine.folder}|{project}-gantt-1")
    assert ("is installed in" in machine.run().stdout) is is_there


def test_ac4_what_is_moved_aside_is_named_before_it_is_moved(machine: Machine) -> None:
    machine.run(*ASKED)
    (machine.folder / ".vikha-installing").write_text("")
    machine.fake("mv", "exit 1")
    result = machine.run(*ASKED)
    assert result.returncode == 1
    assert f"{machine.folder}/.env was there already: it is kept as {machine.folder}/.env.2" in result.stdout


@pytest.mark.parametrize(("volume", "is_said"), [("acme_db", True), ("other_db", False)])
def test_ac4_the_data_of_the_settings_moved_aside_is_said_to_be_in_docker_still(
    machine: Machine, volume: str, *, is_said: bool
) -> None:
    machine.holds("containers")
    machine.holds("volumes")
    machine.run("--name", "acme")
    (machine.folder / ".vikha-installing").write_text("")
    machine.holds("volumes", volume)
    result = machine.run()
    assert result.returncode == 0, result.stderr
    assert ("the volume acme_db still holds" in result.stdout) is is_said
    assert machine.calls("docker volume rm") == []
