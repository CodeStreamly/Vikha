# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An old copy brought back loses nothing and is told truly (#710, AC7): it is known whatever its folder is called, is
stopped only when nothing refuses it, and the last lines name the dump that was loaded (deploy/install-vikha.sh --from).
The machine is install_machine.py's, the old copy test_install_vikha_from.py's."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest
from install_machine import STOP_DUMP, VERSION, Machine
from test_install_vikha_from import old_copy

EARLIER = "gantt-2026-12-20-182018-stop.dump"


@pytest.fixture(name="machine")
def make_machine(tmp_path: Path) -> Machine:
    """A machine with Docker; the old copy is made by each test."""
    return Machine(tmp_path)


def running_copy(machine: Machine, version: str = VERSION, folder: str = "old") -> Path:
    """An old copy that runs, its containers started from this folder beside it."""
    old = old_copy(machine.path, version)
    (old / "compose.yaml").write_text("name: vikha\n")
    machine.holds_copy(machine.path.resolve() / folder, "vikha", "acme.local")
    return old


def said_of_the_data(stdout: str) -> str:
    """The line before the last ones that names the dump."""
    return next(line for line in stdout.splitlines() if "brought back from" in line)


def test_ac7_the_name_asked_for_is_written_over_the_old_copy_s(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION)
    with (old / ".env").open("a") as env:
        env.write("COMPOSE_PROJECT_NAME=acme")
    assert machine.run("--from", str(old), "--name", "vikha").returncode == 0
    assert {line.split(" as ")[1] for line in machine.calls("up in")} == {"vikha"}


def test_a_setting_added_to_a_file_with_no_last_line_break_stands_on_its_own(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION)
    settings = f"VIKHA_VERSION={VERSION}\nVIKHA_FOLDER=x\nCOMPOSE_PROFILES=updater\nVIKHA_UPDATER_URL=x\n"
    (old / ".env").write_text(settings + "VIKHA_DOMAIN=acme.local\nJIRA_PROJECT=ACME")
    machine.run("--from", str(old))
    lines = (machine.folder / ".env").read_text().splitlines()
    assert ("JIRA_PROJECT=ACME" in lines, "VIKHA_PORT=63300" in lines) == (True, True)


def test_ac7_an_old_copy_docker_knows_by_a_link_to_its_folder_is_stopped(machine: Machine) -> None:
    old = running_copy(machine, folder="link")
    (machine.path / "link").symlink_to(old)
    result = machine.run("--from", str(old))
    assert result.returncode == 0, result.stderr
    assert machine.calls("stop in") == [f"stop in {old.resolve()} as vikha"]


def test_ac7_an_old_copy_whose_folder_was_moved_stops_the_run_and_both_folders_are_named(machine: Machine) -> None:
    old = running_copy(machine, folder="before")
    result = machine.run("--from", str(old))
    assert result.returncode == 1
    assert f"the old copy in {old.resolve()} is the project vikha" in result.stderr
    assert f"from {machine.path.resolve() / 'before'}; nothing was changed" in result.stderr
    assert machine.is_untouched()
    # Started once from where it is now, as the refusal says, Docker names that folder.
    assert f"(cd {old.resolve()} && docker compose up -d)" in result.stderr
    machine.holds_copy(old.resolve(), "vikha", "acme.local")
    assert machine.run("--from", str(old)).returncode == 0


def test_ac7_another_copy_of_that_name_is_never_taken_for_the_old_one_moved(machine: Machine) -> None:
    old = running_copy(machine, folder="live")
    (machine.path / "live").mkdir()
    (machine.path / "live/.env").write_text("VIKHA_VERSION=1.6.0\n")
    result = machine.run("--from", str(old))
    assert (result.returncode, machine.is_untouched()) == (1, True)
    assert "docker compose up -d" not in result.stderr
    assert "--name vikha-2" in result.stderr
    asked = machine.run("--from", str(old), "--name", "vikha-2")
    assert (asked.returncode, "--address" in asked.stderr) == (1, True)
    done = machine.run("--from", str(old), "--name", "vikha-2", "--address", "vikha-2.local")
    assert done.returncode == 0, done.stderr
    assert "was not stopped" not in done.stdout


def test_ac7_a_folder_left_without_its_settings_is_the_old_copy_s_place_before_it_was_moved(machine: Machine) -> None:
    old = running_copy(machine, folder="before")
    (machine.path / "before/backups").mkdir(parents=True)
    result = machine.run("--from", str(old))
    assert (result.returncode, machine.is_untouched()) == (1, True)
    assert f"(cd {old.resolve()} && docker compose up -d)" in result.stderr


def test_ac7_a_project_left_running_beside_the_new_copy_is_said_with_the_dump_s_day(machine: Machine) -> None:
    old = running_copy(machine, folder="before")
    result = machine.run("--from", str(old), "--name", "vikha-2", "--address", "team.local")
    assert result.returncode == 0, result.stderr
    assert machine.is_left_running()
    said = next(line for line in result.stdout.splitlines()[-3:] if "was not stopped" in line)
    assert f"started from {machine.path.resolve() / 'before'}" in said
    assert "what was entered in it after 2026-12-20 is not here" in said


@pytest.mark.parametrize("is_running", [True, False])
def test_ac7_an_old_copy_with_no_dump_is_refused_before_anything_is_made(machine: Machine, is_running: bool) -> None:
    old = running_copy(machine) if is_running else old_copy(machine.path, VERSION)
    for dump in (old / "backups").iterdir():
        dump.unlink()
    result = machine.run("--from", str(old))
    assert (result.returncode, "has no dump in backups/" in result.stderr) == (1, True)
    assert machine.is_untouched()


@pytest.mark.parametrize("written", ["", "gantt-2026-12-25.dump"], ids=["none", "the day's alone"])
def test_ac7_an_old_copy_that_wrote_no_last_dump_is_started_again(machine: Machine, written: str) -> None:
    old = running_copy(machine)
    machine.env["STUB_DUMP"] = written
    result = machine.run("--from", str(old))
    assert (
        result.returncode,
        f"wrote no dump as it stopped, so what was entered after {EARLIER}" in result.stderr,
    ) == (
        1,
        True,
    )
    assert machine.calls("up in") == [f"up in {old.resolve()} as "]
    assert not machine.folder.exists()


def test_ac7_the_last_lines_name_the_dump_written_at_the_stop(machine: Machine) -> None:
    result = machine.run("--from", str(running_copy(machine)))
    assert f"its dump {STOP_DUMP}, of 2026-12-25" in said_of_the_data(result.stdout)
    assert (machine.folder / "backups" / STOP_DUMP).read_text() == "last\n"
    assert "the old copy is stopped" in result.stdout
    assert machine.calls("up in") == [f"up in {machine.folder.resolve()} as vikha-2"] * 3


def test_ac7_the_last_lines_name_the_dump_of_a_copy_that_does_not_run_also_after_a_second_run(machine: Machine) -> None:
    machine.env["STUB_FAILS"] = "exec"
    failed = machine.run("--from", str(old_copy(machine.path, VERSION)))
    assert "not finished" in failed.stderr
    assert "brought back from" not in failed.stdout + failed.stderr
    machine.env["STUB_FAILS"] = "nothing"
    result = machine.run()
    assert EARLIER in said_of_the_data(result.stdout)
    assert "stopped" not in result.stdout
    assert "brought back" not in machine.run().stdout


def test_ac7_a_run_that_fails_once_the_data_is_loaded_says_which_data_it_is(machine: Machine) -> None:
    machine.env["STUB_FAILS"] = "compose ps -q gantt"
    failed = machine.run("--from", str(old_copy(machine.path, VERSION)))
    assert (failed.returncode, EARLIER in failed.stderr) == (1, True)


def test_ac7_what_the_machine_warns_of_is_never_run_as_a_command(machine: Machine) -> None:
    machine.fake("sort", 'echo "sort: cannot set the locale" >&2\nexec /usr/bin/sort "$@"')
    old = old_copy(machine.path, VERSION)
    (old / "secrets/workspace.key").unlink()
    result = machine.run("--from", str(old))
    assert result.returncode == 0, result.stderr
    assert "sort: command not found" not in result.stderr


@pytest.mark.parametrize(("version", "port"), [("1.10.0", "64000"), (VERSION, "64001")], ids=["newer", "port"])
def test_ac7_what_can_be_refused_first_is_refused_with_the_old_copy_still_running(
    machine: Machine, version: str, port: str
) -> None:
    old = running_copy(machine, version)
    machine.holds("ports", "64001")
    result = machine.run("--from", str(old), "--port", port)
    assert result.returncode == 1
    assert "nothing was changed" in result.stderr or "port 64001 is in use" in result.stderr
    assert machine.is_left_running()
    assert machine.is_untouched()


def test_ac7_the_old_copy_s_own_port_is_free_once_it_is_stopped(machine: Machine) -> None:
    old = running_copy(machine)
    machine.holds("ports", "63300")
    docker = machine.path / "bin/docker"
    docker.write_text(docker.read_text().replace('"compose stop") ', '"compose stop") : > "$STUB_MACHINE/ports"; '))
    assert machine.run("--from", str(old), "--port", "63300").returncode == 0
    assert "VIKHA_PORT=63300" in machine.env_lines()


def test_ac7_a_refusal_after_the_stop_starts_the_old_copy_again(machine: Machine) -> None:
    old = running_copy(machine)
    machine.holds("ports", "63300")
    result = machine.run("--from", str(old), "--port", "63300")
    assert (result.returncode, "port 63300 is in use" in result.stderr) == (1, True)
    assert machine.calls("up in") == [f"up in {old.resolve()} as "]


def test_ac7_an_old_copy_that_does_not_start_again_is_said_with_the_command(machine: Machine) -> None:
    old = running_copy(machine)
    machine.env |= {"STUB_DUMP": "", "STUB_FAILS": "compose up"}
    said = machine.run("--from", str(old)).stderr
    assert f"to start it: cd {old.resolve()} && docker compose up -d" in said


def test_ac7_a_run_that_failed_keeps_the_old_copy_s_folder_for_the_next_one(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION)
    machine.fake("mkdir", 'case "$*" in *"/vikha/secrets"*) exit 1 ;; esac\nexec /bin/mkdir "$@"')
    assert machine.run("--from", str(old)).returncode == 1
    (machine.path / "bin/mkdir").unlink()
    result = machine.run()
    assert result.returncode == 0, result.stderr
    assert (machine.folder / "secrets/workspace.key").read_text() == "a2V5"


def test_ac7_an_old_copy_named_from_where_the_person_stands_is_said_by_its_whole_path(machine: Machine) -> None:
    old = running_copy(machine)
    result = machine.run("--from", "../old")
    assert result.returncode == 0, result.stderr
    assert f"to start it again: cd {old.resolve()} && docker compose up -d" in result.stdout


def test_ac7_a_run_cut_off_is_not_gone_on_with_another_old_copy(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION)
    machine.folder.mkdir()
    another = machine.path.resolve() / "another"
    shutil.copytree(old, another)
    (machine.folder / ".vikha-installing").write_text(str(another))
    result = machine.run("--from", str(old))
    assert (result.returncode, f"was bringing {another}" in result.stderr) == (1, True)
    assert [path.name for path in machine.folder.iterdir()] == [".vikha-installing"]
    assert machine.run("--from", str(old), "--folder", str(machine.home / "other")).returncode == 0
    assert machine.run("--from", str(another)).returncode == 0


def test_ac7_an_old_copy_moved_since_the_run_that_was_cut_off_is_taken_from_where_it_is(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION)
    machine.folder.mkdir()
    (machine.folder / ".vikha-installing").write_text("/srv/acme")
    assert machine.run("--from", str(old)).returncode == 0


def test_ac7_an_old_address_that_is_not_local_is_neither_asked_nor_opened(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION)
    (old / ".env").write_text((old / ".env").read_text().replace("acme.local", "example.com"))
    result = machine.run("--from", str(old))
    assert result.stdout.splitlines()[-1] == "Vikha is running. Open http://127.0.0.1:63300"
    assert [line for line in machine.calls("curl ") if "example.com" in line] == []
    assert machine.opened() == ["open http://127.0.0.1:63300"]
    assert "--address <name>.local" in result.stdout
