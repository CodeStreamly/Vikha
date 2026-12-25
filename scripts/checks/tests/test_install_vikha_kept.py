# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A copy's settings and secrets are never replaced (#710), whatever a run that was cut off left in its folder: a copy
that was started is opened as it is, what stands where new ones go is moved aside, and every command the refusals advise
leads out of them (deploy/install-vikha.sh). The machine is install_machine.py's."""

from __future__ import annotations

from pathlib import Path

import pytest
from install_machine import VERSION, Machine
from test_install_vikha_from import old_copy

MARK = ".vikha-installing"
BESIDE = ("--name", "vikha-2", "--address", "vikha-2.local")


@pytest.fixture(name="machine")
def make_machine(tmp_path: Path) -> Machine:
    """A machine with Docker."""
    return Machine(tmp_path)


def files(folder: Path) -> dict[str, bytes]:
    """Every file under a folder with what is in it."""
    return {str(path.relative_to(folder)): path.read_bytes() for path in folder.rglob("*") if path.is_file()}


def started(machine: Machine, state: str = "running", begun: str = "") -> dict[str, bytes]:
    """A whole copy in the default folder, started by hand, that still has the mark; what was in it before the mark."""
    machine.run()
    (machine.folder / "secrets/workspace.key").write_text("K")
    before = files(machine.folder)
    (machine.folder / MARK).write_text(begun)
    machine.holds("containers", f"{state}|vikha|vikha.local|{machine.folder}|vikha-gantt-1")
    machine.holds("volumes", "vikha_db")
    return before


@pytest.mark.parametrize("state", ["running", "exited"])
def test_ac5_a_copy_that_was_started_is_opened_as_it_is_and_the_mark_goes(machine: Machine, state: str) -> None:
    before = started(machine, state)
    result = machine.run()
    assert result.returncode == 0, result.stderr
    assert "is installed in" in result.stdout
    assert files(machine.folder) == before


def test_ac5_options_given_to_a_copy_that_was_started_change_nothing_in_it(machine: Machine) -> None:
    before = started(machine)
    assert machine.run(*BESIDE).returncode == 0
    assert files(machine.folder) == before


@pytest.mark.parametrize("part", [".env", "compose.yaml", "secrets/db_password", "secrets/db_admin_password"])
def test_ac4_a_started_copy_that_lacks_a_part_stops_the_run_and_gets_no_new_one(machine: Machine, part: str) -> None:
    whole = started(machine)
    (machine.folder / part).rename(machine.path / "elsewhere")
    before = files(machine.folder)
    result = machine.run()
    assert (result.returncode, f"lacks {part};" in result.stderr) == (1, True)
    assert files(machine.folder) == before
    # Out of it, as it says: a copy beside this one, or the part put back.
    beside = machine.run("--folder", str(machine.home / "other"), *BESIDE)
    assert beside.returncode == 0, beside.stderr
    (machine.path / "elsewhere").rename(machine.folder / part)
    assert machine.run().returncode == 0
    assert files(machine.folder) == whole


def test_ac7_a_started_copy_whose_old_data_never_came_is_opened_and_said_so(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION).resolve()
    before = started(machine, begun=str(old))
    (machine.folder / ".vikha-bring-back").write_text("docker compose exec db loads-the-old-data\n")
    (machine.folder / ".vikha-brought").write_text("install-vikha: brought back from there\n")
    result = machine.run()
    assert result.returncode == 0, result.stderr
    assert f"the data of {old} was not brought into it" in result.stdout
    assert "brought back from" not in result.stdout
    assert machine.calls("docker compose exec db loads-the-old-data") == []
    assert files(machine.folder) == before
    beside = machine.run("--from", str(old), "--folder", str(machine.home / "other"), "--name", "vikha-2")
    assert beside.returncode == 0, beside.stderr


def test_ac4_settings_and_secrets_found_where_new_ones_go_are_moved_aside_and_named(machine: Machine) -> None:
    before = started(machine)
    machine.holds("containers")
    refused = machine.run()
    assert (refused.returncode, "--name vikha-2" in refused.stderr) == (1, True)
    assert {name: text for name, text in files(machine.folder).items() if name != MARK} == before
    result = machine.run("--name", "vikha-2")
    assert result.returncode == 0, result.stderr
    for part in [".env", "secrets"]:
        (kept,) = machine.folder.glob(f"{part}.*-*-*-*[0-9]")
        assert f"{machine.folder}/{part} was there already: it is kept as {kept}" in result.stdout
    (secrets,) = machine.folder.glob("secrets.*")
    (env,) = machine.folder.glob(".env.*-*-*-*[0-9]")
    assert env.read_bytes() == before[".env"]
    assert {f"secrets/{name}": text for name, text in files(secrets).items()} == {
        name: text for name, text in before.items() if name.startswith("secrets/")
    }


def test_ac4_two_runs_in_one_moment_keep_both_settings(machine: Machine) -> None:
    machine.fake("date", "echo 2026-12-25-150000")
    machine.folder.mkdir()
    for text in ["first", "second"]:
        (machine.folder / MARK).write_text("")
        (machine.folder / ".env").write_text(text)
        assert machine.run().returncode == 0
    kept = [path.read_text() for path in machine.folder.glob(".env.2026*")]
    assert sorted(kept) == ["first", "second"]


def test_ac4_the_secrets_of_a_copy_that_lost_its_settings_are_kept(machine: Machine) -> None:
    machine.run()
    before = files(machine.folder / "secrets")
    (machine.folder / ".env").unlink()
    assert machine.run().returncode == 0
    (kept,) = machine.folder.glob("secrets.*")
    assert files(kept) == before


def test_ac4_a_started_copy_that_lost_its_settings_is_never_made_anew_under_another_name(machine: Machine) -> None:
    started(machine)
    for name in [MARK, ".env"]:
        (machine.folder / name).unlink()
    before = files(machine.folder)
    result = machine.run(*BESIDE)
    assert (result.returncode, "lacks .env;" in result.stderr) == (1, True)
    assert files(machine.folder) == before


def test_ac4_another_program_s_folder_is_not_called_a_copy_that_lacks_something(machine: Machine) -> None:
    machine.folder.mkdir()
    (machine.folder / "compose.yaml").write_text("services: {}\n")
    machine.holds("containers", f"running|shop||{machine.folder}|shop-web-1")
    result = machine.run()
    assert (result.returncode, "holds something else already" in result.stderr) == (1, True)


@pytest.mark.parametrize("begun", [None, "old"], ids=["no mark", "marked"])
@pytest.mark.parametrize("spelled", ["old", "link"])
def test_ac7_an_old_copy_s_folder_is_never_the_new_one_s_too(machine: Machine, begun: str | None, spelled: str) -> None:
    old = old_copy(machine.path, VERSION).resolve()
    (machine.path / "link").symlink_to(old)
    if begun:
        (old / MARK).write_text(str(old))
    before = files(old)
    folder = str(machine.path / spelled)
    result = machine.run("--from", str(old), "--folder", folder)
    assert (result.returncode, "are one folder" in result.stderr) == (1, True)
    assert files(old) == before
    assert machine.is_untouched()
    assert machine.run("--from", str(old), "--folder", str(machine.home / "other")).returncode == 0
    assert {name: text for name, text in files(old).items() if name in before} == before


def test_ac7_a_mark_that_names_its_own_folder_as_the_old_one_is_refused(machine: Machine) -> None:
    old = old_copy(machine.path, VERSION).resolve()
    (old / MARK).write_text(str(old))
    before = files(old)
    assert machine.run("--folder", str(old)).returncode == 1
    assert files(old) == before
