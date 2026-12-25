# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One command installs Vikha, asks nothing and opens the page that asks for the company (#710):
deploy/install-vikha.sh, run for real on a machine of fakes (install_machine.py). No container or network is touched.

An old copy brought back is test_install_vikha_from.py's; the guide an agent reads, test_install_guide.py's."""

from __future__ import annotations

from pathlib import Path

import pytest
from install_machine import BUNDLE, VERSION, Machine

VOLUMES = ["db", "data", "secrets", "team", "finance"]


@pytest.fixture(name="machine")
def make_machine(tmp_path: Path) -> Machine:
    """A machine with Docker and no copy of Vikha."""
    return Machine(tmp_path)


def test_ac1_one_command_installs_and_starts_its_own_release_and_ends_with_the_address(
    machine: Machine,
) -> None:
    result = machine.run()
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines()[-1] == "Vikha is running. Open https://vikha.local"
    assert f"VIKHA_VERSION={VERSION}\n" in (machine.folder / ".env").read_text()
    assert machine.env_lines() == ["VIKHA_PORT=63300", "VIKHA_DOMAIN=vikha.local"]
    assert machine.calls("docker compose up") == ["docker compose up -d --wait"]
    assert machine.calls("up in") == [f"up in {machine.folder.resolve()} as "]
    assert [line.split()[-1] for line in machine.calls("curl ") if "github" in line] == [BUNDLE]
    assert machine.calls("typed") == []
    assert list(machine.temporary.iterdir()) == []


def test_ac1_without_orbstack_the_address_is_this_machine_s_port(machine: Machine) -> None:
    machine.env["STUB_ORBSTACK"] = ""
    assert machine.run().stdout.splitlines()[-1] == "Vikha is running. Open http://127.0.0.1:63300"


def test_ac1_another_page_at_the_copy_s_address_is_not_taken_for_the_copy(machine: Machine) -> None:
    machine.env["STUB_ORBSTACK"] = "another"
    assert machine.run().stdout.splitlines()[-1] == "Vikha is running. Open http://127.0.0.1:63300"


def test_ac1_a_folder_named_from_the_root_is_taken_as_it_is(machine: Machine) -> None:
    folder = machine.path / "elsewhere"
    assert machine.run("--folder", str(folder)).returncode == 0
    assert machine.calls("up in") == [f"up in {folder.resolve()} as "]


def test_ac1_the_folder_the_port_the_address_and_the_name_are_options(machine: Machine) -> None:
    machine.folder = machine.home / "acme"
    result = machine.run("--folder", "acme", "--port", "64000", "--address", "acme.local", "--name", "vikha-acme")
    assert result.stdout.splitlines()[-1] == "Vikha is running. Open https://acme.local"
    assert machine.env_lines() == ["VIKHA_PORT=64000", "VIKHA_DOMAIN=acme.local", "COMPOSE_PROJECT_NAME=vikha-acme"]


def test_ac1_a_script_cut_off_before_its_last_line_does_nothing(machine: Machine) -> None:
    machine.script.write_text("".join(machine.script.read_text().splitlines(keepends=True)[:-1]))
    result = machine.run()
    assert (result.returncode, result.stdout, result.stderr) == (0, "", "")
    assert machine.calls("") == []


@pytest.mark.parametrize(("system", "opener"), [("Darwin", "open"), ("Linux", "xdg-open")])
def test_ac2_the_copy_s_address_is_opened_and_neither_name_nor_address_of_the_company_is_asked(
    machine: Machine, system: str, opener: str
) -> None:
    machine.env["STUB_SYSTEM"] = system
    result = machine.run()
    assert machine.opened() == [f"{opener} https://vikha.local"]
    assert "?" not in result.stdout + result.stderr
    assert "company" not in result.stdout + result.stderr


def test_ac2_a_machine_that_opens_no_browser_is_still_told_the_address(machine: Machine) -> None:
    (machine.path / "bin/open").write_text("#!/bin/sh\nexit 1\n")
    result = machine.run()
    assert (result.returncode, result.stdout.splitlines()[-1]) == (0, "Vikha is running. Open https://vikha.local")


def test_ac3_the_next_free_port_is_taken_and_named(machine: Machine) -> None:
    machine.holds("ports", "63300", "63301")
    result = machine.run()
    assert result.returncode == 0, result.stderr
    assert "install-vikha: port 63300 is in use; this copy takes 63302" in result.stdout.splitlines()
    assert "VIKHA_PORT=63302" in machine.env_lines()


def test_ac3_a_port_the_person_named_is_never_changed_for_another(machine: Machine) -> None:
    machine.holds("ports", "64000")
    result = machine.run("--port", "64000")
    assert result.returncode == 1
    assert "port 64000 is in use; name another with --port" in result.stderr
    assert machine.is_untouched()


def test_ac4_an_address_another_copy_has_changes_nothing_and_names_the_option(machine: Machine) -> None:
    machine.holds_copy("/srv/acme", "acme", "vikha.local")
    result = machine.run()
    assert result.returncode == 1
    assert "the address vikha.local already belongs to /srv/acme" in result.stderr
    assert "--address" in result.stderr
    assert "--name" not in result.stderr
    assert machine.is_untouched()


def test_ac4_an_address_under_another_copy_s_is_that_copy_s(machine: Machine) -> None:
    machine.holds_copy("/srv/acme", "acme", "vikha.local")
    assert machine.run("--address", "team.vikha.local").returncode == 1
    assert machine.run("--address", "team.local").returncode == 0


@pytest.mark.parametrize(
    ("held", "line"),
    [("containers", "exited|vikha|acme.local|/srv/acme|vikha-db-1"), *[("volumes", f"vikha_{x}") for x in VOLUMES]],
)
def test_ac4_a_name_whose_data_is_there_changes_nothing_and_names_the_option(
    machine: Machine, held: str, line: str
) -> None:
    machine.holds(held, line)
    result = machine.run()
    assert result.returncode == 1
    assert "the name vikha, which Docker keeps a copy's data under, already belongs to" in result.stderr
    assert "--name" in result.stderr
    assert "--address" not in result.stderr
    assert machine.is_untouched()


def test_ac4_both_are_said_at_once(machine: Machine) -> None:
    machine.holds_copy("/srv/acme", "vikha", "vikha.local")
    said = machine.run().stderr
    assert "--address" in said
    assert "--name" in said
    assert "that folder is gone" in said
    assert "INSTALL.md#remove-a-copy" in said
    assert "--folder /srv/acme" not in said


def test_ac4_a_folder_that_holds_something_else_is_left_as_it_is(machine: Machine) -> None:
    machine.folder.mkdir()
    (machine.folder / "notes.txt").write_text("kept")
    result = machine.run()
    assert (result.returncode, "--folder" in result.stderr) == (1, True)
    assert [path.name for path in machine.folder.iterdir()] == ["notes.txt"]


def test_ac4_a_folder_named_from_here_is_said_by_its_full_path(machine: Machine) -> None:
    (machine.home / "acme").write_text("a file")
    assert f"{machine.home}/acme holds something else already" in machine.run("--folder", "acme").stderr


def test_ac5_a_second_run_downloads_and_changes_nothing_starts_the_copy_and_opens_it(machine: Machine) -> None:
    machine.run()
    machine.opened()
    before = {path: path.read_bytes() for path in machine.folder.rglob("*") if path.is_file()}
    (machine.path / "calls.log").unlink()
    machine.holds_copy(machine.folder, "vikha", "vikha.local")
    machine.holds("volumes", "vikha_db")
    result = machine.run()
    assert (result.returncode, result.stdout.splitlines()[-1]) == (0, "Vikha is running. Open https://vikha.local")
    assert [line for line in machine.calls("curl ") if "github" in line] == []
    assert machine.calls("docker compose up") == ["docker compose up -d --wait"]
    assert machine.opened() == ["open https://vikha.local"]
    assert {path: path.read_bytes() for path in machine.folder.rglob("*") if path.is_file()} == before


def test_ac5_options_change_nothing_in_a_copy_that_is_there_and_it_says_so(machine: Machine) -> None:
    machine.run()
    result = machine.run("--port", "64000")
    assert "it keeps its port, address and name" in result.stdout
    assert "VIKHA_PORT=63300" in machine.env_lines()


def test_ac5_a_copy_whose_start_failed_is_started_by_the_same_command(machine: Machine) -> None:
    machine.env["STUB_FAILS"] = "compose up"
    failed = machine.run()
    assert failed.returncode == 1
    assert "docker: compose up failed" in failed.stderr
    assert "run the same command again" in failed.stderr
    machine.env["STUB_FAILS"] = "nothing"
    assert machine.run().returncode == 0


def test_a_folder_that_could_not_be_made_ready_is_marked_and_nothing_is_started(machine: Machine) -> None:
    openssl = machine.path / "bin/openssl"
    openssl.write_text("#!/bin/sh\necho 'openssl: no random bytes' >&2\nexit 1\n")
    openssl.chmod(0o755)
    result = machine.run()
    assert (result.returncode, "openssl: no random bytes" in result.stderr) == (1, True)
    assert (machine.folder / ".vikha-installing").exists()
    assert machine.calls("docker compose up") == []


def test_a_copy_run_from_a_checkout_is_started_from_there_not_here(machine: Machine) -> None:
    machine.folder.mkdir()
    (machine.folder / ".env").write_text("VIKHA_VERSION=local\n")
    result = machine.run()
    assert (result.returncode, "no compose.yaml" in result.stderr) == (1, True)
    assert machine.calls("docker compose up") == []


def test_docker_that_does_not_answer_is_said_in_its_own_words(machine: Machine) -> None:
    machine.env["STUB_FAILS"] = "ps --all"
    result = machine.run()
    assert result.returncode == 1
    assert "docker: ps --all failed" in result.stderr
    assert "start Docker" in result.stderr
    assert machine.is_untouched()


@pytest.mark.parametrize(
    "args",
    [
        ["--port"],
        ["--port", "80a"],
        ["--port", "70000"],
        ["--address", "https://a.local"],
        ["--address", "example.com"],
        ["--name", "A"],
        ["x", "y"],
    ],
)
def test_an_option_that_cannot_be_read_is_refused_before_anything(machine: Machine, args: list[str]) -> None:
    assert machine.run(*args).returncode == 2
    assert machine.is_untouched()
