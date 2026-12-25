# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""install.sh run on a copy that is there already keeps the address it answers at (#683): deploy/install.sh.

Every copy made before 0.13.1 that names no address answers at vikha-team.local, so install.sh names it in .env; one
made since answers at vikha.local with no line. What an upgrade does with it: test_upgrade_address.py.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest
from test_install_from import INSTALL, new_copy, old_copy, run

ALL_SET = "COMPOSE_PROFILES=updater\nVIKHA_FOLDER=/acme\nVIKHA_UPDATER_URL=http://updater:8090\n"
NOTHING = "install: this copy has everything; nothing was changed\n"


def installed(tmp_path: Path, env: str) -> tuple[str, str]:
    """What install.sh says on a copy with this .env, and the .env it leaves."""
    folder = new_copy(tmp_path)
    (folder / "secrets").mkdir()
    (folder / "secrets/updater_secret").write_text("kept")
    (folder / ".env").write_bytes(env.encode())
    done = run(folder)
    assert done.returncode == 0, done.stderr
    return done.stdout, (folder / ".env").read_bytes().decode()


def installed_again(tmp_path: Path, env: str) -> tuple[str, str]:
    """What install.sh says on a copy with this .env, and what it adds at the end of the file, the rest as it was."""
    said, after = installed(tmp_path, env)
    assert after.startswith(env)
    return said, after.removeprefix(env)


@pytest.mark.parametrize("version", ["0.5.0", "0.13.0", '"0.13.0"', "0.13.0-rc.1", "edge-1a2b3c4", "local"])
def test_ac3_a_copy_made_before_the_new_default_is_given_a_line_that_names_its_address(
    tmp_path: Path, version: str
) -> None:
    said, added = installed_again(tmp_path, f"VIKHA_VERSION={version}\n{ALL_SET}")
    assert added.splitlines()[1].startswith("# Where this copy answered before 0.13.1")
    assert added.splitlines()[2:] == ["VIKHA_DOMAIN=vikha-team.local"]
    assert said.splitlines() == [
        "install: VIKHA_DOMAIN=vikha-team.local is now named in .env: this copy keeps the address it has",
        "install: restart the copy to start what was added: docker compose up -d",
    ]


@pytest.mark.parametrize("line", ["VIKHA_DOMAIN=", "export VIKHA_DOMAIN=''", "VIKHA_DOMAIN:", "VIKHA_DOMAIN= # none"])
def test_ac3_a_line_that_names_nothing_gives_way_to_the_one_that_names_the_address(tmp_path: Path, line: str) -> None:
    said, env = installed(tmp_path, f"VIKHA_VERSION=0.13.0\n{line}\n{ALL_SET}")
    assert "this copy keeps the address it has" in said
    assert env.startswith(f"VIKHA_VERSION=0.13.0\n{ALL_SET}")
    assert [text for text in env.splitlines() if "VIKHA_DOMAIN" in text] == ["VIKHA_DOMAIN=vikha-team.local"]


SINCE = ["0.13.1", '"0.13.1"', "0.13.1 ", "0.13.1 # pinned", "0.13.1\r", "0.13.1-rc.1", "0.13.10", "0.14.0", "1.0.0"]


@pytest.mark.parametrize("version", SINCE)
def test_a_copy_made_since_the_new_default_is_left_alone(tmp_path: Path, version: str) -> None:
    assert installed_again(tmp_path, f"VIKHA_VERSION={version}\n{ALL_SET}") == (NOTHING, "")


@pytest.mark.parametrize(
    "line", ["VIKHA_DOMAIN=acme.local", "VIKHA_DOMAIN: 'acme.local'", "export VIKHA_DOMAIN=a.local"]
)
def test_ac4_a_copy_that_names_its_address_is_installed_again_with_no_line_changed(tmp_path: Path, line: str) -> None:
    assert installed_again(tmp_path, f"VIKHA_VERSION=0.13.0\n{ALL_SET}{line}\n") == (NOTHING, "")


def test_an_updater_s_setting_in_any_form_is_not_given_a_second_line(tmp_path: Path) -> None:
    env = "VIKHA_VERSION=0.13.1\nexport COMPOSE_PROFILES=\nVIKHA_FOLDER: /acme\nVIKHA_UPDATER_URL = http://acme:1\n"
    assert installed_again(tmp_path, env) == (NOTHING, "")


UTF_8 = os.environ | {"LC_ALL": "en_US.UTF-8"}


def test_an_address_is_written_beside_a_byte_that_is_not_utf_8(tmp_path: Path) -> None:
    folder = new_copy(tmp_path)
    (folder / ".env").write_bytes(b"# caf\xe9\nVIKHA_VERSION=0.13.0\nVIKHA_DOMAIN=\n")
    call = ["bash", str(INSTALL), "--keep-address", str(folder)]
    assert subprocess.run(call, capture_output=True, check=False, env=UTF_8).stderr == b""
    env = (folder / ".env").read_bytes()
    assert (env.startswith(b"# caf\xe9\n"), env.count(b"VIKHA_DOMAIN=")) == (True, 1)


def test_an_old_copy_with_a_byte_that_is_not_utf_8_is_brought_back(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / ".env").write_bytes(b"# caf\xe9\n" + (old / ".env").read_bytes())
    call = ["bash", str(INSTALL), str(folder), "--from", str(old)]
    assert subprocess.run(call, capture_output=True, check=False, env=UTF_8).stderr == b""
    assert (folder / ".env").read_bytes().startswith(b"# caf\xe9\nVIKHA_VERSION=1.5.0\n")


def test_an_address_that_cannot_be_written_whole_leaves_the_settings_as_they_were(tmp_path: Path) -> None:
    folder = new_copy(tmp_path)
    env = f"VIKHA_VERSION=0.13.0\nVIKHA_DOMAIN=\n{ALL_SET}JIRA_PROJECT={'A' * 2000}\n"
    (folder / ".env").write_text(env)
    # A file may grow to one block here, as on a disk that is full.
    call = ["bash", "-c", 'ulimit -f 1; exec bash "$@"', "_", str(INSTALL), "--keep-address", str(folder)]
    assert subprocess.run(call, capture_output=True, check=False).returncode != 0
    assert (folder / ".env").read_text() == env
    assert list(folder.glob(".env.a*")) == []


def test_an_address_is_written_with_the_file_s_own_permissions(tmp_path: Path) -> None:
    folder = new_copy(tmp_path)
    (folder / ".env").write_text("VIKHA_VERSION=0.13.0\n")
    (folder / ".env").chmod(0o640)
    run(folder, "--keep-address", str(folder))
    assert (folder / ".env").stat().st_mode & 0o777 == 0o640
