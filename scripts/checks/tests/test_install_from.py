# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A new copy is brought back from an old copy's folder by `install.sh --from` (#366).

install.sh runs for real in a temporary folder that holds what it reads from a bundle (`.env.example` with the
version written in, `compose.yaml`); the old copy is a folder made here with invented settings. No container,
image or network is touched: loading the dump into the database is install-vikha.sh's step, and proven
with real containers by scripts/checks/copy_back.sh (#375).
"""

from __future__ import annotations

import os
import shlex
import subprocess
from pathlib import Path

import pytest
from repo import ROOT

INSTALL = ROOT / "deploy/install.sh"


def new_copy(tmp_path: Path) -> Path:
    """A new copy's folder with the bundle's files install.sh reads, at version 1.6.0."""
    folder = tmp_path / "copy"
    folder.mkdir()
    example = (ROOT / "deploy/.env.example").read_text(encoding="utf-8").replace("@VERSION@", "1.6.0")
    (folder / ".env.example").write_text(example)
    (folder / "compose.yaml").write_text((ROOT / "deploy/compose.yaml").read_text(encoding="utf-8"))
    return folder


def old_copy(tmp_path: Path, version: str = "1.5.0") -> Path:
    """An old copy's folder at this version: its settings, secrets, team, finance and two dumps."""
    old = tmp_path / "old"
    for name in ["secrets", "team", "finance", "backups"]:
        (old / name).mkdir(parents=True)
    (old / ".env").write_text(
        f"VIKHA_VERSION={version}\nVIKHA_FOLDER={old}\nVIKHA_DOMAIN=acme.local\n"
        "JIRA_PROJECT=ACME\nCOMPOSE_PROFILES=updater\n"
    )
    for name, text in {"db_password": "cGFzcw==", "db_admin_password": "YWRtaW4=", "workspace.key": "a2V5"}.items():
        (old / "secrets" / name).write_text(text)
    (old / "team/config.toml").write_text('timezone = "Europe/Lisbon"\n')
    (old / "finance/payments.json").write_text("[]\n")
    (old / "backups/gantt-2026-12-20-182018-stop.dump").write_text("newest")
    (old / "backups/gantt-2026-12-20.dump").write_text("older")
    os.utime(old / "backups/gantt-2026-12-20.dump", (1_797_000_000, 1_797_000_000))
    return old


def run(folder: Path, *args: str) -> subprocess.CompletedProcess[str]:
    """install.sh in the folder, with its arguments."""
    return subprocess.run(["bash", str(INSTALL), *args], cwd=folder, capture_output=True, text=True, check=False)


def refusal_that_makes_nothing(tmp_path: Path, old: Path) -> str:
    """What `--from` this folder is refused with, the new copy's folder left as the bundle was unpacked."""
    folder = new_copy(tmp_path)
    result = run(folder, "--from", str(old))
    assert result.returncode == 1
    assert sorted(path.name for path in folder.iterdir()) == [".env.example", "compose.yaml"]
    return result.stderr


def test_a_new_copy_sets_no_tracker_so_the_page_can_set_it(tmp_path: Path) -> None:
    folder = new_copy(tmp_path)
    assert run(folder).returncode == 0
    env = (folder / ".env").read_text()
    set_here = [line for line in env.splitlines() if line.startswith(("ATLASSIAN_SITE=", "JIRA_PROJECT="))]
    assert set_here == ["ATLASSIAN_SITE=", "JIRA_PROJECT="]


def test_ac2_a_copy_from_an_old_folder_takes_its_secrets_team_finance_and_dumps(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    assert run(folder, "--from", str(old)).returncode == 0
    secrets = sorted(path.name for path in (folder / "secrets").iterdir())
    assert secrets == ["db_admin_password", "db_password", "updater_secret", "workspace.key"]
    assert (folder / "secrets/workspace.key").read_text() == "a2V5"
    assert (folder / "secrets/workspace.key").stat().st_mode & 0o777 == 0o600
    assert (folder / "team/config.toml").read_text() == 'timezone = "Europe/Lisbon"\n'
    assert (folder / "finance/payments.json").read_text() == "[]\n"
    assert sorted(path.name for path in (folder / "backups").iterdir()) == [
        "gantt-2026-12-20-182018-stop.dump",
        "gantt-2026-12-20.dump",
    ]


def test_ac2_the_old_settings_come_with_this_folder(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    run(folder, "--from", str(old))
    env = (folder / ".env").read_text()
    assert f"VIKHA_FOLDER={folder.resolve()}\n" in env
    assert "VIKHA_DOMAIN=acme.local\nJIRA_PROJECT=ACME\n" in env
    assert [line for line in env.splitlines() if "VIKHA_DOMAIN" in line] == ["VIKHA_DOMAIN=acme.local"]
    assert "VIKHA_UPDATER_URL=http://updater:8090\n" in env


@pytest.mark.parametrize("named", ["", "VIKHA_DOMAIN=\n"], ids=["no line", "an empty line"])
def test_ac1_an_old_copy_that_names_no_address_is_brought_back_at_the_default_one(tmp_path: Path, named: str) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path, "0.13.0")
    env = (old / ".env").read_text().replace("VIKHA_DOMAIN=acme.local\n", named)
    (old / ".env").write_text(env)
    run(folder, "--from", str(old))
    brought = [line for line in (folder / ".env").read_text().splitlines() if line.startswith("VIKHA_DOMAIN")]
    assert brought == ["VIKHA_DOMAIN=vikha.local"]
    # The upgrade that then moves its data runs install.sh on it once more: the address stays.
    said = run(folder)
    assert "vikha-team.local" not in said.stdout + (folder / ".env").read_text()


@pytest.mark.parametrize("line", ["", "VIKHA_DOMAIN=", "export VIKHA_DOMAIN=a.local", "VIKHA_DOMAIN : a.local"])
def test_the_guide_s_check_counts_one_address_in_every_form(tmp_path: Path, line: str) -> None:
    guide = (ROOT / "deploy/INSTALL.md").read_text(encoding="utf-8")
    check = guide[guide.index("`grep -c", guide.index("### Change a copy's address or port")) :].split("`")[1]
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / ".env").write_text((old / ".env").read_text().replace("VIKHA_DOMAIN=acme.local", line))
    run(folder, "--from", str(old))
    counted = subprocess.run(["bash", "-c", check], cwd=folder, capture_output=True, text=True, check=False)
    assert counted.stdout == "1\n"


@pytest.mark.parametrize("line", ["export VIKHA_VERSION=1.5.0", "VIKHA_VERSION: 1.5.0", "VIKHA_VERSION=1.5.0 # ours"])
def test_an_old_version_is_read_and_written_in_every_form_compose_takes(tmp_path: Path, line: str) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    env = (old / ".env").read_text().replace("VIKHA_VERSION=1.5.0", line).replace("VIKHA_FOLDER=", "VIKHA_FOLDER: ")
    (old / ".env").write_text(env)
    assert last_command_and_version(folder, old) == ("bash upgrade.sh 1.6.0", "VIKHA_VERSION=1.5.0")
    folders = [text for text in (folder / ".env").read_text().splitlines() if text.startswith("VIKHA_FOLDER")]
    assert folders == [f"VIKHA_FOLDER={folder.resolve()}"]


def test_a_pre_release_is_moved_to_the_release_of_its_number(tmp_path: Path) -> None:
    answer = last_command_and_version(new_copy(tmp_path), old_copy(tmp_path, "1.6.0-rc.1"))
    assert answer == ("bash upgrade.sh 1.6.0", "VIKHA_VERSION=1.6.0-rc.1")


def last_command_and_version(folder: Path, old: Path) -> tuple[str, str]:
    """The last command `--from` prints, and the version the new copy's .env names."""
    said = run(folder, "--from", str(old)).stdout.splitlines()
    env = (folder / ".env").read_text().splitlines()
    return said[-1], next(line for line in env if line.startswith("VIKHA_VERSION="))


def test_a_dump_of_an_older_release_is_moved_to_this_one_by_the_upgrade_with_its_steps(tmp_path: Path) -> None:
    answer = last_command_and_version(new_copy(tmp_path), old_copy(tmp_path, "1.5.0"))
    assert answer == ("bash upgrade.sh 1.6.0", "VIKHA_VERSION=1.5.0")


def test_a_dump_of_the_same_release_is_started_at_once(tmp_path: Path) -> None:
    answer = last_command_and_version(new_copy(tmp_path), old_copy(tmp_path, "1.6.0"))
    assert answer == ("docker compose up -d", "VIKHA_VERSION=1.6.0")


def test_a_dump_of_an_edge_build_is_started_on_that_build(tmp_path: Path) -> None:
    answer = last_command_and_version(new_copy(tmp_path), old_copy(tmp_path, "edge-1a2b3c4"))
    assert answer == ("docker compose up -d", "VIKHA_VERSION=edge-1a2b3c4")


def test_an_old_copy_with_no_dump_starts_on_this_bundle_s_version(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    for dump in (old / "backups").iterdir():
        dump.unlink()
    answer = last_command_and_version(folder, old)
    assert answer == (
        "install: the old copy left no dump in backups/; start it as a new one: docker compose up -d",
        "VIKHA_VERSION=1.6.0",
    )


def test_an_old_copy_newer_than_this_bundle_number_by_number_is_refused_and_nothing_is_made(tmp_path: Path) -> None:
    old = old_copy(tmp_path, "1.10.0")
    assert refusal_that_makes_nothing(tmp_path, old) == (
        f"install: {old} runs 1.10.0, newer than this bundle's 1.6.0: unpack the bundle of 1.10.0 or a newer one\n"
    )


def test_ac2_an_old_copy_whose_key_is_only_in_docker_is_told_how_to_take_it_out(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / "secrets/workspace.key").unlink()
    result = run(folder, "--from", str(old))
    assert result.returncode == 0
    assert result.stderr.splitlines() == [
        f"install: {old}/secrets/ holds no workspace.key, the key that opens the tokens kept in the data (the tracker's).",
        "install: before the first start take it out of the old copy's container, or the tokens are to be set again:",
        (
            f"(cd {old} && docker compose cp gantt:/data/workspace.key secrets/workspace.key) &&"
            f" cat {old}/secrets/workspace.key > secrets/workspace.key && chmod 600 secrets/workspace.key"
        ),
    ]


def test_ac2_an_old_copy_that_keeps_its_key_in_the_folder_is_warned_of_nothing(tmp_path: Path) -> None:
    assert run(new_copy(tmp_path), "--from", str(old_copy(tmp_path))).stderr == ""


def test_the_team_s_own_container_settings_come_with_the_copy(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / "compose.override.yaml").write_text("services: {}\n")
    run(folder, "--from", str(old))
    assert (folder / "compose.override.yaml").read_text() == "services: {}\n"


def test_container_settings_that_are_a_link_are_refused(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / "compose.override.yaml").symlink_to(old / ".env")
    result = run(folder, "--from", str(old))
    assert (result.returncode, result.stderr) == (1, f"install: {old}/compose.override.yaml is not a plain file\n")


def test_a_folder_whose_name_sed_would_read_is_written_as_it_is(tmp_path: Path) -> None:
    parent = tmp_path / "R&D|x"
    parent.mkdir()
    folder, old = new_copy(parent), old_copy(tmp_path)
    run(folder, "--from", str(old))
    brought = (folder / ".env").read_text()
    (folder / ".env").unlink()
    run(folder)
    line = f"VIKHA_FOLDER={folder.resolve()}\n"
    assert (line in brought, line in (folder / ".env").read_text()) == (True, True)


def test_ac2_a_secret_is_the_person_s_alone_from_the_moment_it_is_written(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / "secrets/db_password").chmod(0o644)
    (old / "secrets").chmod(0o755)
    (old / "team").chmod(0o000)
    try:
        stopped = run(folder, "--from", str(old))
    finally:
        (old / "team").chmod(0o755)
    assert stopped.returncode == 1
    assert (folder / "secrets/db_password").stat().st_mode & 0o777 == 0o600
    assert (folder / "secrets").stat().st_mode & 0o777 == 0o700


def test_ac4_a_secret_that_is_a_link_is_refused(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    elsewhere = tmp_path / "elsewhere"
    elsewhere.write_text("not a secret of the copy")
    (old / "secrets/confluence.env").symlink_to(elsewhere)
    result = run(folder, "--from", str(old))
    assert (result.returncode, result.stderr) == (1, f"install: {old}/secrets/confluence.env is not a plain file\n")
    assert not (folder / "secrets/confluence.env").exists()


def test_ac3_it_names_the_newest_dump_and_the_commands_that_load_it(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    said = run(folder, "--from", str(old)).stdout
    assert "docker compose up -d --wait db\n" in said
    assert "backups/gantt-2026-12-20-182018-stop.dump\n" in said
    assert "restore_into" in said


def test_ac4_an_old_folder_that_holds_no_copy_is_refused_and_nothing_is_made(tmp_path: Path) -> None:
    empty = tmp_path / "empty"
    empty.mkdir()
    assert refusal_that_makes_nothing(tmp_path, empty) == f"install: {empty} holds no copy (.env and secrets/)\n"


def test_ac4_a_folder_that_is_a_copy_already_takes_nothing_from_the_old_one(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (folder / ".env").write_text("VIKHA_DOMAIN=kept.local\n")
    result = run(folder, "--from", str(old))
    assert (result.returncode, result.stderr) == (
        1,
        f"install: {folder.resolve()} is a copy already; --from needs a new folder\n",
    )
    assert (folder / ".env").read_text() == "VIKHA_DOMAIN=kept.local\n"


def test_a_dump_s_name_is_one_word_of_the_command_whatever_is_in_it(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / "backups/a copy; $(b).dump").write_text("newest")
    beside = tmp_path / "bundle"
    beside.mkdir()
    (beside / "install.sh").write_text(INSTALL.read_text())
    named = 'newest_dump() { echo "$1/a copy; \\$(b).dump"; }\n'
    (beside / "backups.sh").write_text((ROOT / "scripts/backups.sh").read_text() + named)
    call = ["bash", str(beside / "install.sh"), "--from", str(old)]
    said = subprocess.run(call, cwd=folder, capture_output=True, text=True, check=True).stdout
    words = shlex.split(next(line for line in said.splitlines() if "restore_into" in line))
    assert words[3:] == ["_", "backups/a copy; $(b).dump"]
