# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the install command (#710, deploy/install-vikha.sh) takes for its own on a machine and what it leaves alone:
a folder, a port, a name and an address that are somebody else's, a download that is not whole, a run that was cut off.
The machine is install_machine.py's."""

from __future__ import annotations

import stat
from pathlib import Path

import pytest
from install_machine import SCRIPT, Machine

EXAMPLE = "VIKHA_VERSION=1.6.0\n"


@pytest.fixture(name="machine")
def make_machine(tmp_path: Path) -> Machine:
    """A machine with Docker and no copy of Vikha."""
    return Machine(tmp_path)


def contents(folder: Path) -> dict[str, str]:
    """Every file of a folder, by its name."""
    return {path.name: path.read_text() for path in folder.iterdir()}


@pytest.mark.parametrize(
    "files",
    [
        {".env": "PORT=80\n", "compose.yaml": "name: shop\n"},
        {".env.example": "PORT=80\n", "compose.yaml": "name: shop\n"},
        {".env.example": "VIKHA_VERSION=@VERSION@\n", "compose.yaml": "name: vikha\n"},
        {".env.example": EXAMPLE, ".env": "PORT=80\n"},
    ],
    ids=["a project that runs", "a project not set up", "a clone of Vikha", "a bundle with another .env"],
)
def test_ac4_a_folder_that_is_not_vikha_s_is_neither_started_nor_written_into(
    machine: Machine, files: dict[str, str]
) -> None:
    machine.folder.mkdir()
    for name, text in files.items():
        (machine.folder / name).write_text(text)
    result = machine.run()
    assert (result.returncode, "holds something else already" in result.stderr) == (1, True)
    assert contents(machine.folder) == files
    assert machine.calls("docker compose up") == []


def test_ac1_a_bundle_unpacked_and_never_set_up_is_taken(machine: Machine) -> None:
    machine.folder.mkdir()
    (machine.folder / ".env.example").write_text(EXAMPLE)
    assert machine.run().returncode == 0


def test_ac1_the_line_run_inside_the_new_folder_finds_it_free(machine: Machine) -> None:
    machine.folder.mkdir()
    (machine.folder / "install-vikha.sh").write_text(machine.script.read_text())
    assert machine.run().returncode == 0


def test_a_run_cut_off_while_it_copied_goes_on_by_the_same_command(machine: Machine) -> None:
    machine.folder.mkdir()
    (machine.folder / ".vikha-installing").write_text("")
    (machine.folder / "INSTALL.md").write_text("half")
    assert machine.run().returncode == 0
    assert not (machine.folder / ".vikha-installing").exists()


def test_a_run_cut_off_before_its_settings_were_written_writes_them_the_next_time(machine: Machine) -> None:
    machine.run("--address", "acme.local")
    (machine.folder / ".vikha-installing").write_text("")
    with (machine.folder / ".env").open("a") as env:
        env.write("COMPOSE_PROJECT_NAME=half\n")
    assert machine.run("--address", "team.local").returncode == 0
    assert machine.env_lines() == ["VIKHA_PORT=63300", "VIKHA_DOMAIN=team.local"]


def test_a_script_that_is_no_release_s_names_the_guide_s_line_and_changes_nothing(machine: Machine) -> None:
    machine.script = SCRIPT
    result = machine.run()
    assert (result.returncode, "deploy/INSTALL.md#install" in result.stderr) == (1, True)
    assert machine.is_untouched()


@pytest.mark.parametrize("missing", ["install-checks.sh", "backups.sh", "install.sh"])
def test_a_bundle_that_lacks_a_part_fails_and_says_which(machine: Machine, missing: str) -> None:
    machine.rebundle(missing)
    result = machine.run()
    assert (result.returncode, f"lacks {missing}" in result.stderr) == (1, True)
    assert machine.is_untouched()


def test_a_run_that_bash_itself_ends_is_never_taken_for_a_success(machine: Machine) -> None:
    """The bash of macOS (3.2) hands its EXIT trap a 0 when a `source` fails."""
    machine.rebundle("install-checks.sh", 0o000)
    result = machine.run()
    assert (result.returncode, "Permission denied" in result.stderr) == (1, True)
    assert machine.is_untouched()


def test_the_bundle_is_asked_over_https_alone_with_a_time_limit_and_again_when_it_fails(machine: Machine) -> None:
    machine.run()
    download = next(call for call in machine.calls("curl ") if call.endswith(".tar.gz"))
    for option in ["--proto =https", "--connect-timeout 20", "--retry 3"]:
        assert f" {option} " in download


def test_a_bundle_that_cannot_be_downloaded_changes_nothing(machine: Machine) -> None:
    machine.env["STUB_BUNDLE"] = "none"
    result = machine.run()
    assert (result.returncode, "could not be downloaded" in result.stderr) == (1, True)
    assert machine.is_untouched()


def test_ac3_a_port_that_takes_a_connection_and_says_nothing_is_in_use(machine: Machine) -> None:
    machine.holds("ports", "63300")
    machine.env["STUB_ANSWER"] = "52"
    machine.run()
    assert "VIKHA_PORT=63301" in machine.env_lines()


def test_ac4_a_volume_whose_name_only_ends_so_is_nobody_s_data_here(machine: Machine) -> None:
    machine.holds("volumes", "my-vikha_db", "vikha_db_old", "vikha-dev_db")
    assert machine.run().returncode == 0
    assert machine.calls("up in") == [f"up in {machine.folder.resolve()} as "]


def test_ac4_a_container_of_no_project_is_named_by_its_own_name(machine: Machine) -> None:
    machine.holds("containers", "running||vikha.local||shop")
    assert "the address vikha.local already belongs to the container shop\n" in machine.run().stderr


def test_ac4_a_copy_that_is_there_is_offered_to_be_opened(machine: Machine) -> None:
    there = machine.path / "there"
    there.mkdir()
    (there / ".env").write_text(EXAMPLE)
    machine.holds_copy(there, "vikha", "acme.local")
    assert f"to open that copy instead: the same command with --folder {there} alone" in machine.run().stderr


def test_what_the_person_s_shell_exports_does_not_win_over_the_copy_s_settings(machine: Machine) -> None:
    names = ["COMPOSE_PROJECT_NAME", "COMPOSE_FILE", "VIKHA_PORT", "VIKHA_DOMAIN"]
    docker = machine.path / "bin/docker"
    seen = "".join(f'[ -z "${name}" ] || echo "exported {name}" >> "$STUB_LOG"\n' for name in names)
    docker.write_text(docker.read_text().replace("#!/bin/sh\n", f'#!/bin/sh\n[ "$2" = version ] || {{\n{seen}}}\n', 1))
    machine.env |= dict.fromkeys(names, "elsewhere")
    machine.run()
    assert machine.calls("exported") == []


def test_the_settings_stay_the_person_s_alone(machine: Machine) -> None:
    machine.run("--port", "64000", "--name", "acme")
    assert stat.S_IMODE((machine.folder / ".env").stat().st_mode) == 0o600
