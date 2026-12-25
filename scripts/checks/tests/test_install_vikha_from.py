# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An old copy is brought back by naming its folder alone (#710, AC7): deploy/install-vikha.sh --from, which hands the
folder to install.sh and runs what that prints. The machine is install_machine.py's, the old copy
test_install_from.py's."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from install_machine import VERSION, Machine
from test_install_from import old_copy as made

LOADS = "docker exec "


def old_copy(tmp_path: Path, version: str) -> Path:
    """test_install_from.py's old copy, its dumps written before today."""
    old = made(tmp_path, version)
    os.utime(old / "backups/gantt-2026-12-20-182018-stop.dump", (1_797_100_000, 1_797_100_000))
    return old


def refusal(machine: Machine, old: Path) -> str:
    """What bringing this folder back is refused with, nothing made and nothing changed in Docker."""
    result = machine.run("--from", str(old))
    assert result.returncode == 1
    assert machine.is_untouched()
    return result.stderr


@pytest.fixture(name="machine")
def make_machine(tmp_path: Path) -> Machine:
    """A machine with Docker; the old copy is made by each test."""
    return Machine(tmp_path)


def test_ac7_the_old_copy_s_data_is_loaded_before_the_first_start_and_nothing_is_asked(
    machine: Machine, tmp_path: Path
) -> None:
    old = old_copy(tmp_path, VERSION)
    result = machine.run("--from", str(old))
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines()[-1] == "Vikha is running. Open https://acme.local"
    assert (machine.folder / "secrets/workspace.key").read_text() == "a2V5"
    assert machine.calls("docker compose up") == [
        "docker compose up -d --wait db",
        "docker compose up -d",
        "docker compose up -d --wait",
    ]
    log = machine.calls("docker ")
    assert log.index("docker compose up -d --wait db") < log.index(next(x for x in log if x.startswith(LOADS)))
    assert not (machine.folder / ".vikha-bring-back").exists()


def test_ac7_an_old_copy_in_this_docker_is_stopped_first_and_keeps_its_data_and_name(
    machine: Machine, tmp_path: Path
) -> None:
    old = old_copy(tmp_path, VERSION)
    (old / "compose.yaml").write_text("name: vikha\n")
    machine.holds_copy(old, "vikha", "acme.local")
    machine.holds("volumes", "vikha_db", "vikha-2_db")
    result = machine.run("--from", str(old))
    assert result.returncode == 0, result.stderr
    assert machine.calls("stop in") == [f"stop in {old.resolve()} as vikha"]
    assert "COMPOSE_PROJECT_NAME=vikha-3" in machine.env_lines()
    assert {line.split(" as ")[1] for line in machine.calls("up in")} == {"vikha-3"}
    assert "VIKHA_DOMAIN=acme.local" in machine.env_lines()


def test_ac7_an_old_copy_that_is_stopped_already_is_left_so(machine: Machine, tmp_path: Path) -> None:
    old = old_copy(tmp_path, VERSION)
    machine.holds("containers", f"exited|vikha|acme.local|{old}|vikha-db-1")
    assert machine.run("--from", str(old)).returncode == 0
    assert machine.calls("stop in") == []


def test_ac7_the_old_copy_s_own_name_asked_for_by_name_is_never_changed_for_another(
    machine: Machine, tmp_path: Path
) -> None:
    old = old_copy(tmp_path, VERSION)
    machine.holds("containers", f"exited|vikha|acme.local|{old}|vikha-db-1")
    result = machine.run("--from", str(old), "--name", "vikha")
    assert (result.returncode, "the name vikha" in result.stderr) == (1, True)
    assert machine.is_untouched()


def test_ac7_the_old_copy_s_port_is_kept(machine: Machine, tmp_path: Path) -> None:
    old = old_copy(tmp_path, VERSION)
    with (old / ".env").open("a") as env:
        env.write("VIKHA_PORT=64100\n")
    assert machine.run("--from", str(old)).returncode == 0
    assert "VIKHA_PORT=64100" in machine.env_lines()


def test_ac7_data_left_in_docker_by_nobody_known_stops_it(machine: Machine, tmp_path: Path) -> None:
    machine.holds("volumes", "vikha_db")
    assert "--name" in refusal(machine, old_copy(tmp_path, VERSION))


def test_ac7_an_old_copy_that_runs_from_a_checkout_is_to_be_stopped_by_hand(machine: Machine, tmp_path: Path) -> None:
    old = old_copy(tmp_path, VERSION)
    machine.holds_copy(old, "vikha", "acme.local")
    assert "stop it first" in refusal(machine, old)


def test_ac7_data_that_was_not_loaded_is_loaded_by_the_next_run_never_started_empty(
    machine: Machine, tmp_path: Path
) -> None:
    old = old_copy(tmp_path, VERSION)
    machine.env["STUB_FAILS"] = "exec"
    failed = machine.run("--from", str(old))
    assert failed.returncode == 1
    assert "run the same command again" in failed.stderr
    assert machine.calls("docker compose up") == ["docker compose up -d --wait db"]
    machine.env["STUB_FAILS"] = "nothing"
    (tmp_path / "calls.log").unlink()
    assert machine.run("--from", str(old)).returncode == 0
    assert machine.calls(LOADS) != []


def test_ac7_a_key_kept_in_docker_alone_is_taken_out_before_the_first_start(machine: Machine, tmp_path: Path) -> None:
    old = old_copy(tmp_path, VERSION)
    (old / "secrets/workspace.key").unlink()
    result = machine.run("--from", str(old))
    assert result.returncode == 0, result.stderr
    assert machine.calls("docker compose cp") == [
        "docker compose cp gantt:/data/workspace.key secrets/workspace.key",
    ]
    assert "set the tracker's token again" in result.stdout


def test_ac7_a_folder_that_holds_no_copy_is_refused_and_nothing_is_made(machine: Machine, tmp_path: Path) -> None:
    assert "holds no copy" in refusal(machine, tmp_path / "bin")


def test_ac7_an_old_copy_is_never_brought_into_a_copy_that_is_there(machine: Machine, tmp_path: Path) -> None:
    machine.run()
    before = (machine.folder / ".env").read_text()
    result = machine.run("--from", str(old_copy(tmp_path, VERSION)))
    assert (result.returncode, "--folder" in result.stderr) == (1, True)
    assert (machine.folder / ".env").read_text() == before
