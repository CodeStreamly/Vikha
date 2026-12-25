# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An upgrade never moves a copy to another address (#683): deploy/upgrade.sh and the bundle's own install.sh.

The bundle is the real one (scripts/bundle.sh), so the install.sh the upgrade runs is the one a copy gets. A copy made
before 0.13.1 that names no address answered at vikha-team.local, the default of its compose file; the upgrade writes
that name into its .env before the new compose file, whose default is vikha.local, starts. The stubs are
test_upgrade.py's; curl serves the bundle and answers /health.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest
from repo import ROOT
from shellstubs import calls
from test_upgrade import copy_folder, upgrade
from test_upgrade_bundle import CURL

SETTINGS = "COMPOSE_PROFILES=\nVIKHA_FOLDER=/acme\nVIKHA_UPDATER_URL=http://updater:8090\n"
KEPT = (
    "\n# Where this copy answered before 0.13.1, when a copy that names no address began to answer at vikha.local;"
    " added by install.sh.\nVIKHA_DOMAIN=vikha-team.local\n"
)
SAID = "install: VIKHA_DOMAIN=vikha-team.local is now named in .env: this copy keeps the address it has"


def copy_on(tmp_path: Path, version: str, more: str = "") -> Path:
    """A copy's folder run from its own files, on the version, with everything but an address."""
    folder = copy_folder(tmp_path, env=f"VIKHA_VERSION={version}\n{SETTINGS}{more}")
    (folder / "compose.yaml").write_text("the older release's\n")
    (folder / "secrets").mkdir()
    (folder / "secrets/updater_secret").write_text("kept")
    return folder


def started_with(tmp_path: Path) -> str:
    """The .env the app was last started with."""
    return (tmp_path / "calls.log.env").read_text()


def move(tmp_path: Path, version: str, health: str = "", **extra: str) -> subprocess.CompletedProcess[str]:
    """The upgrade to the version with its real bundle; /health answers as `health`, the version when not given."""
    folder, out = tmp_path / "copy", tmp_path / "out"
    subprocess.run(["bash", str(ROOT / "scripts/bundle.sh"), version, str(out)], check=True, capture_output=True)
    bundle = str(out / f"vikha-deploy-{version}.tar.gz")
    stubs = {"STUB_BUNDLE": bundle, "STUB_ORIGIN": bundle, "STUB_HEALTH": health or version}
    compose = str(folder / "compose.yaml")
    return upgrade(tmp_path, version, str(folder), curl=CURL, **({"VIKHA_COMPOSE_FILE": compose} | stubs | extra))


@pytest.mark.parametrize("running", ["0.12.2", "0.13.0", "edge-abc1234", "local"])
def test_ac3_a_copy_of_an_earlier_release_that_names_no_address_keeps_the_one_it_has(
    tmp_path: Path, running: str
) -> None:
    folder = copy_on(tmp_path, running)
    done = move(tmp_path, "0.13.1")
    assert done.returncode == 0, done.stderr
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.1\n{SETTINGS}{KEPT}"
    assert SAID in done.stdout.splitlines()
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.13.1; open https://vikha-team.local"


def test_ac3_a_second_upgrade_adds_nothing(tmp_path: Path) -> None:
    folder = copy_on(tmp_path, "0.13.0")
    move(tmp_path, "0.13.1")
    again = move(tmp_path, "0.13.2")
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.2\n{SETTINGS}{KEPT}"
    assert SAID not in again.stdout
    assert again.stdout.splitlines()[-1] == "upgrade: the copy runs 0.13.2; open https://vikha-team.local"


def test_ac3_a_copy_that_went_back_keeps_the_same_address_and_names_it_once(tmp_path: Path) -> None:
    folder = copy_on(tmp_path, "0.13.0")
    went_back = move(tmp_path, "0.13.1", health="0.13.0")
    assert (went_back.returncode, (folder / "compose.yaml").read_text()) == (4, "the older release's\n")
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.0\n{SETTINGS}{KEPT}"
    assert move(tmp_path, "0.13.1").returncode == 0
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.1\n{SETTINGS}{KEPT}"


def test_ac3_a_copy_run_from_a_checkout_keeps_its_address_and_gets_nothing_else(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path, env="VIKHA_VERSION=0.13.0\n")
    done = upgrade(tmp_path, "0.13.1", str(folder), health="0.13.1")
    assert done.returncode == 0, done.stderr
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.1\n{KEPT}"
    assert started_with(tmp_path) == f"VIKHA_VERSION=0.13.0\n{KEPT}"
    assert sorted(path.name for path in folder.iterdir()) == [".env", "backups"]
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.13.1; open https://vikha-team.local"


def test_ac3_a_checkout_copy_whose_step_fails_comes_back_at_the_address_it_has(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path, env="VIKHA_VERSION=0.13.0\n")
    step = ("step", "0.13.1/acme", "shell", "Fail.", "", "false", "true")
    (tmp_path / "plan").write_text("".join(f"{field}\0" for field in step))
    done = upgrade(tmp_path, "0.13.1", str(folder), health="0.13.0", STUB_PLAN=str(tmp_path / "plan"))
    assert (done.returncode, "upgrade: 0.13.1/acme failed" in done.stderr) == (4, True)
    assert started_with(tmp_path) == f"VIKHA_VERSION=0.13.0\n{KEPT}"
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.0\n{KEPT}"


@pytest.mark.skipif(os.geteuid() == 0, reason="root writes a read-only file all the same")
def test_ac3_a_checkout_copy_whose_env_cannot_be_written_is_not_stopped(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path, env="VIKHA_VERSION=0.13.0\n")
    (folder / ".env").chmod(0o400)
    done = upgrade(tmp_path, "0.13.1", str(folder), health="0.13.1")
    assert done.returncode == 1
    assert [line for line in calls(tmp_path) if " stop " in line or " up " in line] == []


def test_a_folder_named_with_a_slash_at_its_end_is_still_run_from_its_own_files(tmp_path: Path) -> None:
    folder = copy_on(tmp_path, "0.13.0")
    done = move(tmp_path, "0.13.1", VIKHA_COMPOSE_FILE=f"{folder}//compose.yaml")
    assert done.returncode == 0, done.stderr
    assert (folder / "compose.yaml").read_text() == (ROOT / "deploy/compose.yaml").read_text()
    assert [line for line in calls(tmp_path) if " --file " in line and "compose " in line] == []


def test_the_new_version_is_recorded_beside_a_byte_that_is_not_utf_8(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path)
    (folder / ".env").write_bytes(b"# caf\xe9\nVIKHA_VERSION=0.13.0\nVIKHA_DOMAIN=acme.local\n")
    done = upgrade(tmp_path, "0.13.1", str(folder), health="0.13.1", LC_ALL="en_US.UTF-8")
    assert done.returncode == 0, done.stderr
    assert (folder / ".env").read_bytes() == b"# caf\xe9\nVIKHA_VERSION=0.13.1\nVIKHA_DOMAIN=acme.local\n"


FORMS = [
    "export VIKHA_DOMAIN=acme.local",
    "VIKHA_DOMAIN: acme.local",
    "VIKHA_DOMAIN = acme.local",
    "VIKHA_DOMAIN=acme.local # ours",
    "VIKHA_DOMAIN='acme.local' ",
]


@pytest.mark.parametrize("line", FORMS)
def test_ac4_the_address_is_read_in_every_form_compose_takes(tmp_path: Path, line: str) -> None:
    folder = copy_on(tmp_path, "0.13.0", f"{line}\n")
    done = move(tmp_path, "0.13.1")
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.1\n{SETTINGS}{line}\n"
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.13.1; open https://acme.local"


@pytest.mark.parametrize("line", ["export VIKHA_VERSION=0.13.0", "VIKHA_VERSION: 0.13.0", "VIKHA_VERSION = 0.13.0"])
def test_the_new_version_is_recorded_in_place_of_the_line_it_was_read_from(tmp_path: Path, line: str) -> None:
    folder = copy_folder(tmp_path, env=f"{line}\nVIKHA_DOMAIN=acme.local\n")
    done = upgrade(tmp_path, "0.13.1", str(folder), health="0.13.1")
    assert done.returncode == 0, done.stderr
    assert (folder / ".env").read_text() == "VIKHA_VERSION=0.13.1\nVIKHA_DOMAIN=acme.local\n"


def test_ac4_a_copy_that_names_its_address_is_upgraded_with_no_line_changed_but_the_version(tmp_path: Path) -> None:
    folder = copy_on(tmp_path, "0.13.0", "VIKHA_DOMAIN=acme.local\n")
    done = move(tmp_path, "0.13.1")
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.1\n{SETTINGS}VIKHA_DOMAIN=acme.local\n"
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.13.1; open https://acme.local"


def test_a_copy_that_already_answers_at_the_new_default_is_left_alone_and_told_it(tmp_path: Path) -> None:
    folder = copy_on(tmp_path, "0.13.1")
    done = move(tmp_path, "0.13.2")
    assert (folder / ".env").read_text() == f"VIKHA_VERSION=0.13.2\n{SETTINGS}"
    assert done.stdout.splitlines()[-1] == "upgrade: the copy runs 0.13.2; open https://vikha.local"
